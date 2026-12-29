import type { Turn } from "./speakers"

const HOST_NAME = "xyz.folionote.speakers"

interface HostReply {
  id: number
  ready?: boolean
  turns?: Turn[]
  error?: string
}

/**
 * The program on this Mac that tells voices apart, whichever service writes
 * the lines. Without it the lines just don't say who is speaking.
 */
export class VoiceListener {
  private port: chrome.runtime.Port | null = null
  private pending = new Map<number, (turns: Turn[]) => void>()
  private nextId = 1

  connect(): void {
    if (this.port) return
    const port = chrome.runtime.connectNative(HOST_NAME)
    this.port = port
    port.onMessage.addListener((reply: HostReply) => {
      if (reply.error)
        console.error("Telling voices apart failed:", reply.error)
      this.pending.get(reply.id)?.(reply.turns ?? [])
      this.pending.delete(reply.id)
    })
    port.onDisconnect.addListener(() => {
      console.error("Voice program stopped:", chrome.runtime.lastError?.message)
      if (this.port === port) this.stop()
    })
  }

  close(): void {
    this.port?.disconnect()
    this.stop()
  }

  /** Turns in seconds from the start of the audio; none without the program. */
  listen(pcm: string): Promise<Turn[]> {
    const { port } = this
    if (!port) return Promise.resolve([])
    const id = this.nextId++
    return new Promise((resolve) => {
      this.pending.set(id, resolve)
      port.postMessage({ id, pcm })
    })
  }

  private stop(): void {
    this.port = null
    for (const resolve of this.pending.values()) resolve([])
    this.pending.clear()
  }
}
