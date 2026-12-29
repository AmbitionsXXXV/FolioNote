import { PANEL_PORT } from "../shared/protocol"
import type {
  AudioChunk,
  LineStop,
  PageMessage,
  PanelMessage
} from "../shared/protocol"
import { isSupportedUrl } from "../shared/site"
import type { TimeRange } from "../shared/timeline"
import { CloudRecognizer } from "./cloud-recognizer"
import { LocalRecognizer } from "./recognizer"
import type { Recognizer, RecognizerStatus } from "./recognizer"
import type { Turn } from "./speakers"
import type { RecognizedLine } from "./speech"
import { getStored, subscribeStored } from "./storage"
import {
  allLines,
  allTurns,
  heardRanges,
  placeInVideo,
  replaceChunk
} from "./transcript"
import type { TranscriptChunk, TranscriptLine } from "./transcript"
import { VoiceListener } from "./voice-listener"

export interface SessionState {
  videoUrl: string
  title: string
  hasVideo: boolean
  time: number
  duration: number
  paused: boolean
  rate: number
  lines: TranscriptLine[]
  turns: Turn[]
  /** Stretches of the video that have been recognized. */
  heard: TimeRange[]
  /** Audio is on its way to becoming lines. */
  recognizing: boolean
  recognizer: RecognizerStatus
  /** Whisper models found on this Mac; empty until the program has started. */
  localModels: string[]
  captureFailed: boolean
}

const INITIAL: SessionState = {
  videoUrl: "",
  title: "",
  hasVideo: false,
  time: 0,
  duration: 0,
  paused: true,
  rate: 1,
  lines: [],
  turns: [],
  heard: [],
  recognizing: false,
  recognizer: "off",
  localModels: [],
  captureFailed: false
}

const videoKey = (url: string): string => {
  const { origin, pathname } = new URL(url)
  return origin + pathname
}

/**
 * Joins the page in one tab to the recognizer. The transcript lives in
 * chrome.storage.session: it survives reopening the panel, stays in memory and
 * is gone when the browser quits. Only what the reader saves is kept.
 */
export class Session {
  private state = INITIAL
  private readonly listeners = new Set<() => void>()
  private readonly tabId: number
  private recognizer: Recognizer | null = null
  private readonly voices = new VoiceListener()
  /** What the current recognizer was made from. */
  private service = ""
  private port: chrome.runtime.Port | null = null
  private chunks: TranscriptChunk[] = []
  private visit = ""
  private queue: { chunk: AudioChunk; visit: string }[] = []
  private working = false

  constructor(tabId: number) {
    this.tabId = tabId
  }

  readonly getState = (): SessionState => this.state

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  async start(): Promise<void> {
    chrome.tabs.onUpdated.addListener((tabId, change) => {
      if (tabId === this.tabId && change.status === "complete") {
        void this.connectPage()
      }
    })
    const applySettings = () => {
      this.useChosenService()
      if (getStored("settings").speakers) this.voices.connect()
      else this.voices.close()
    }
    applySettings()
    subscribeStored(applySettings)
    await this.connectPage()
  }

  retryRecognizer(): void {
    this.recognizer?.connect()
  }

  /** Starts over with the service from the settings, if that has changed. */
  private useChosenService(): void {
    const { service, models } = getStored("transcribe")
    const model = models[service]
    const key = service === "local" ? "" : getStored("keys")[service]
    const chosen = JSON.stringify([service, model, key])
    if (chosen === this.service) return
    this.service = chosen
    this.recognizer?.close()

    const recognizer =
      service === "local"
        ? new LocalRecognizer(model, () => {
            if (recognizer !== this.recognizer) return
            const { models: localModels } = recognizer as LocalRecognizer
            if (localModels.length > 0) this.update({ localModels })
            this.showStatus()
          })
        : new CloudRecognizer(service, model, key, () => {
            if (recognizer === this.recognizer) this.showStatus()
          })
    this.recognizer = recognizer
    recognizer.connect()
  }

  private showStatus(): void {
    this.update({ recognizer: this.recognizer?.status ?? "off" })
    void this.work()
  }

  send(message: PanelMessage): void {
    this.port?.postMessage(message)
  }

  seek(time: number, play = true): void {
    // Shown at once; the page confirms with its own report.
    this.update({ time })
    this.send({ type: "seek", time, play })
  }

  setLineStop(stop: LineStop | null): void {
    this.send({ type: "line-stop", stop })
  }

  private update(patch: Partial<SessionState>): void {
    this.state = { ...this.state, ...patch }
    for (const listener of this.listeners) listener()
  }

  private async connectPage(): Promise<void> {
    const tab = await chrome.tabs.get(this.tabId)
    if (!(tab.url && isSupportedUrl(tab.url))) return
    this.port?.disconnect()
    this.port = null
    const videoUrl = videoKey(tab.url)
    this.visit = crypto.randomUUID()
    this.queue = []
    if (videoUrl !== this.state.videoUrl) {
      const stored = await chrome.storage.session.get(videoUrl)
      this.chunks = (stored[videoUrl] as TranscriptChunk[] | undefined) ?? []
    }
    this.update({
      videoUrl,
      hasVideo: false,
      captureFailed: false,
      recognizing: false,
      lines: allLines(this.chunks),
      turns: allTurns(this.chunks),
      heard: heardRanges(this.chunks)
    })

    await chrome.scripting.executeScript({
      target: { tabId: this.tabId },
      files: ["content.js"]
    })
    const port = chrome.tabs.connect(this.tabId, { name: PANEL_PORT })
    this.port = port
    port.onMessage.addListener((message: PageMessage) => this.receive(message))
    port.onDisconnect.addListener(() => {
      if (this.port === port) this.port = null
    })
    this.sendHeard()
  }

  private sendHeard(): void {
    this.send({ type: "covered", ranges: heardRanges(this.chunks) })
  }

  private receive(message: PageMessage): void {
    switch (message.type) {
      case "video": {
        this.update({ hasVideo: message.found, title: message.title })
        break
      }
      case "time": {
        const { time, duration, paused, rate } = message
        this.update({ time, duration, paused, rate })
        break
      }
      case "audio": {
        this.queue.push({ chunk: message.chunk, visit: this.visit })
        void this.work()
        break
      }
      case "capture-failed": {
        console.error("Audio capture failed:", message.message)
        this.update({ captureFailed: true })
        break
      }
      default: {
        break
      }
    }
  }

  /** One chunk at a time: Whisper would only run them one by one anyway. */
  private async work(): Promise<void> {
    const { recognizer } = this
    if (this.working || recognizer?.status !== "ready") return
    const next = this.queue.shift()
    if (!next) {
      this.update({ recognizing: false })
      return
    }
    this.working = true
    this.update({ recognizing: true })
    try {
      const { chunk, visit } = next
      const [heard, turns] = chunk.silent
        ? [[], []]
        : await Promise.all([
            recognizer.recognize(chunk.pcm),
            this.voices.listen(chunk.pcm)
          ])
      if (visit === this.visit) await this.keep(chunk, visit, heard, turns)
    } catch (error) {
      console.error("Recognition failed:", error)
      // Not heard after all: playing this part again gets another try.
      this.sendHeard()
    } finally {
      this.working = false
    }
    await this.work()
  }

  private async keep(
    chunk: AudioChunk,
    visit: string,
    heard: RecognizedLine[],
    turns: Turn[]
  ): Promise<void> {
    this.chunks = replaceChunk(this.chunks, {
      key: `${visit}:${chunk.id}`,
      start: chunk.start,
      end: chunk.end,
      partial: chunk.partial,
      lines: placeInVideo(chunk, heard),
      turns: placeInVideo(chunk, turns)
    })
    this.update({
      lines: allLines(this.chunks),
      turns: allTurns(this.chunks),
      heard: heardRanges(this.chunks)
    })
    await chrome.storage.session.set({ [this.state.videoUrl]: this.chunks })
  }
}
