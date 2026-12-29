import { fromBase64, toBase64 } from "../shared/base64"
import type { Recognizer, RecognizerStatus } from "./recognizer"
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

const LANGUAGE = "ja"
const LANGUAGE_REGION = "ja-JP"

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
