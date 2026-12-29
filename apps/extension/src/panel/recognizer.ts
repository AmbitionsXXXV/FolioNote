const HOST_NAME = "xyz.folionote.asr"

export interface RecognizedLine {
  /** Seconds from the start of the chunk. */
  start: number
  end: number
  text: string
}

interface HostReply {
  id: number
  ready?: boolean
  lines?: RecognizedLine[]
  error?: string
}

export type RecognizerStatus = "starting" | "ready" | "off"

interface PendingRequest {
  resolve: (lines: RecognizedLine[]) => void
  reject: (error: Error) => void
}

/** The Whisper program on this Mac. The browser starts it when we connect. */
export class Recognizer {
  status: RecognizerStatus = "off"
  private port: chrome.runtime.Port | null = null
  private pending = new Map<number, PendingRequest>()
  private nextId = 1
  private readonly onStatus: () => void

  constructor(onStatus: () => void) {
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
      const reason = chrome.runtime.lastError?.message ?? "Recognizer stopped"
      this.port = null
      for (const request of this.pending.values()) {
        request.reject(new Error(reason))
      }
      this.pending.clear()
      this.setStatus("off")
    })
  }

  recognize(pcm: string): Promise<RecognizedLine[]> {
    const { port } = this
    if (!port) return Promise.reject(new Error("Recognizer is not running"))
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      port.postMessage({ id, pcm })
    })
  }

  private receive(reply: HostReply): void {
    if (reply.ready) {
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
