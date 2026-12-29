import type { RecognizedLine } from "./speech"

const HOST_NAME = "xyz.folionote.asr"

/** "no-key" and "bad-key" need the reader; "off" may pass with a retry. */
export type RecognizerStatus =
  | "starting"
  | "ready"
  | "off"
  | "no-key"
  | "bad-key"

export interface Recognizer {
  readonly status: RecognizerStatus
  connect(): void
  close(): void
  recognize(pcm: string): Promise<RecognizedLine[]>
}

interface HostReply {
  id: number
  ready?: boolean
  /** Whisper models already on this Mac. */
  models?: string[]
  lines?: RecognizedLine[]
  error?: string
}

interface PendingRequest {
  resolve: (lines: RecognizedLine[]) => void
  reject: (error: Error) => void
}

/** The Whisper program on this Mac. The browser starts it when we connect. */
export class LocalRecognizer implements Recognizer {
  status: RecognizerStatus = "off"
  models: string[] = []
  private port: chrome.runtime.Port | null = null
  private pending = new Map<number, PendingRequest>()
  private nextId = 1
  private readonly model: string
  private readonly onStatus: () => void

  constructor(model: string, onStatus: () => void) {
    this.model = model
    this.onStatus = onStatus
  }

  connect(): void {
    if (this.port) return
    const port = chrome.runtime.connectNative(HOST_NAME)
    this.port = port
    this.setStatus("starting")
    port.onMessage.addListener((reply: HostReply) => this.receive(reply))
    port.onDisconnect.addListener(() => {
      // Reading lastError marks it as handled; "off" is all the panel shows.
      this.stop(chrome.runtime.lastError?.message ?? "Recognizer stopped")
    })
  }

  close(): void {
    this.port?.disconnect()
    this.stop("Recognizer closed")
  }

  recognize(pcm: string): Promise<RecognizedLine[]> {
    const { port } = this
    if (!port) return Promise.reject(new Error("Recognizer is not running"))
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      port.postMessage({ id, pcm, model: this.model })
    })
  }

  private stop(reason: string): void {
    this.port = null
    for (const request of this.pending.values()) {
      request.reject(new Error(reason))
    }
    this.pending.clear()
    this.setStatus("off")
  }

  private receive(reply: HostReply): void {
    if (reply.ready) {
      this.models = reply.models ?? []
      this.setStatus("ready")
      return
    }
    const request = this.pending.get(reply.id)
    if (!request) return
    this.pending.delete(reply.id)
    if (reply.lines) request.resolve(reply.lines)
    else request.reject(new Error(reply.error ?? "Recognition failed"))
  }

  private setStatus(status: RecognizerStatus): void {
    this.status = status
    this.onStatus()
  }
}
