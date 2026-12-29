import { fromBase64, toBase64 } from "../shared/base64"
import {
  cloudHeaders,
  geminiUrl,
  openaiUrl,
  problemOf,
  requestJson
} from "./services"
import type { CloudId } from "./services"
import { linesFromText, linesFromWords, wavFile } from "./speech"
import type { RecognizedLine } from "./speech"

const HOST_NAME = "xyz.folionote.asr"
const LANGUAGE = "ja"
const LANGUAGE_REGION = "ja-JP"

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

interface GeminiReply {
  candidates?: {
    content?: {
      parts?: {
        text?: string
        audioTranscription?: {
          words?: { word: string; startOffset?: string; endOffset?: string }[]
        }
      }[]
    }
  }[]
}

/** Offsets look like "1.300s"; a zero is left out. */
const offsetSeconds = (offset: string | undefined): number =>
  offset ? Number.parseFloat(offset) : 0

async function transcribeWithGemini(
  model: string,
  key: string,
  samples: Uint8Array
): Promise<RecognizedLine[]> {
  const reply = (await requestJson(
    geminiUrl(`models/${encodeURIComponent(model)}:generateContent`),
    {
      method: "POST",
      headers: {
        ...cloudHeaders("gemini", key),
        "content-type": "application/json"
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                inlineData: {
                  mimeType: "audio/wav",
                  data: toBase64(wavFile(samples))
                }
              }
            ]
          }
        ],
        generationConfig: {
          audioTranscriptionConfig: {
            languageCodes: [LANGUAGE_REGION],
            wordTimestamp: true
          }
        }
      })
    }
  )) as GeminiReply
  const parts = reply.candidates?.[0]?.content?.parts ?? []
  const words = parts.flatMap((part) => part.audioTranscription?.words ?? [])
  if (words.length > 0) {
    return linesFromWords(
      words.map((word) => ({
        text: word.word,
        start: offsetSeconds(word.startOffset),
        end: offsetSeconds(word.endOffset)
      }))
    )
  }
  return linesFromText(parts.map((part) => part.text ?? "").join(""), samples)
}

async function transcribeWithOpenai(
  model: string,
  key: string,
  samples: Uint8Array
): Promise<RecognizedLine[]> {
  const form = new FormData()
  form.set(
    "file",
    new Blob([wavFile(samples)], { type: "audio/wav" }),
    "audio.wav"
  )
  form.set("model", model)
  form.append("languages[]", LANGUAGE)
  const reply = (await requestJson(openaiUrl("audio/transcriptions"), {
    method: "POST",
    headers: cloudHeaders("openai", key),
    body: form
  })) as { text?: string }
  return linesFromText(reply.text ?? "", samples)
}

/** A speech service the reader picked, paid for with their own key. */
export class CloudRecognizer implements Recognizer {
  status: RecognizerStatus = "off"
  private readonly service: CloudId
  private readonly model: string
  private readonly key: string
  private readonly onStatus: () => void

  constructor(
    service: CloudId,
    model: string,
    key: string,
    onStatus: () => void
  ) {
    this.service = service
    this.model = model
    this.key = key
    this.onStatus = onStatus
  }

  connect(): void {
    this.setStatus(this.key ? "ready" : "no-key")
  }

  close(): void {
    this.status = "off"
  }

  async recognize(pcm: string): Promise<RecognizedLine[]> {
    const samples = fromBase64(pcm)
    const transcribe =
      this.service === "gemini" ? transcribeWithGemini : transcribeWithOpenai
    try {
      return await transcribe(this.model, this.key, samples)
    } catch (error) {
      const problem = problemOf(error)
      if (this.status === "ready") {
        if (problem === "key") this.setStatus("bad-key")
        // Offline, over quota or an unknown model: stop until a retry.
        else this.setStatus("off")
      }
      throw error
    }
  }

  private setStatus(status: RecognizerStatus): void {
    this.status = status
    this.onStatus()
  }
}
