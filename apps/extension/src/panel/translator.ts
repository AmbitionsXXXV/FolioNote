import { problemOf, requestJson, ServiceError } from "./services"
import type { ChatTarget, ServiceProblem } from "./services"
import type { TranscriptLine } from "./transcript"

/** Enough for the model to follow the talk, small enough to come back soon. */
const BATCH_LINES = 20
const CONTEXT_LINES = 4
/** Lines come in several updates while audio is being recognized. */
const SETTLE_MS = 400
const CODE_FENCE = /^```(?:json)?\s*|\s*```$/gu

const INSTRUCTIONS = `你在翻译一段日语口语节目的字幕，读者在用它学日语。
把 lines 里的每一句翻译成自然、口语的简体中文，和原句一一对应，不合并、不省略、不解释。
人名保持原文的写法。字幕是语音识别出来的，有明显听错的词时按上下文理解。
before 是前面的几句，只用来理解上下文，不要翻译。
只回复 JSON：{"translations": ["…"]}，数量和 lines 相同。`

const REPLY_FORMAT = {
  type: "json_schema",
  json_schema: {
    name: "translations",
    strict: true,
    schema: {
      type: "object",
      properties: {
        translations: { type: "array", items: { type: "string" } }
      },
      required: ["translations"],
      additionalProperties: false
    }
  }
}

type Line = Pick<TranscriptLine, "start" | "text">

export const lineKey = ({ start, text }: Line): string =>
  `${start.toFixed(2)} ${text}`

/** The translations in a reply, or null when they don't match the lines. */
export function readTranslations(
  content: string,
  count: number
): string[] | null {
  try {
    const reply = JSON.parse(content.trim().replace(CODE_FENCE, "")) as {
      translations?: unknown
    }
    const { translations } = reply
    const fits =
      Array.isArray(translations) &&
      translations.length === count &&
      translations.every((text) => typeof text === "string")
    return fits ? (translations as string[]) : null
  } catch {
    return null
  }
}

async function translate(
  target: ChatTarget,
  before: string[],
  lines: string[]
): Promise<string[]> {
  const reply = (await requestJson(target.url, {
    method: "POST",
    headers: { ...target.headers, "content-type": "application/json" },
    body: JSON.stringify({
      model: target.model,
      messages: [
        { role: "system", content: INSTRUCTIONS },
        { role: "user", content: JSON.stringify({ before, lines }) }
      ],
      response_format: REPLY_FORMAT
    })
  })) as { choices?: { message?: { content?: string } }[] }
  const content = reply.choices?.[0]?.message?.content ?? ""
  const translations = readTranslations(content, lines.length)
  if (translations) return translations
  if (lines.length === 1) {
    throw new ServiceError("failed", "The reply was not a translation")
  }
  // A line was merged or dropped: smaller batches leave less room for that.
  const half = Math.ceil(lines.length / 2)
  const first = await translate(target, before, lines.slice(0, half))
  const rest = await translate(
    target,
    lines.slice(Math.max(0, half - CONTEXT_LINES), half),
    lines.slice(half)
  )
  return [...first, ...rest]
}

export interface TranslatorState {
  texts: ReadonlyMap<string, string>
  problem: ServiceProblem | null
}

const EMPTY: TranslatorState = { texts: new Map(), problem: null }
const storageKey = (videoUrl: string): string => `zh:${videoUrl}`

/**
 * Translates the lines of one video in the background. Like the transcript,
 * the result stays in memory until the browser quits.
 */
export class Translator {
  private state = EMPTY
  private readonly listeners = new Set<() => void>()
  private videoUrl = ""
  private lines: readonly Line[] = []
  private target: ChatTarget | null = null
  private time = 0
  private timer: ReturnType<typeof setTimeout> | undefined
  private working = false
  /** Goes up when the video or the service changes, to drop late replies. */
  private round = 0

  readonly getState = (): TranslatorState => this.state

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Call with everything that is on screen; only what is new gets sent. */
  async want(
    videoUrl: string,
    lines: readonly Line[],
    target: ChatTarget | null
  ): Promise<void> {
    const sameTarget = JSON.stringify(target) === JSON.stringify(this.target)
    this.target = target
    this.lines = lines
    if (videoUrl !== this.videoUrl) {
      this.videoUrl = videoUrl
      this.round += 1
      const key = storageKey(videoUrl)
      const stored =
        await chrome.storage.session.get<Record<string, [string, string][]>>(
          key
        )
      if (videoUrl !== this.videoUrl) return
      this.update({ texts: new Map(stored[key]), problem: null })
    } else if (!sameTarget) {
      this.round += 1
      this.update({ ...this.state, problem: null })
    }
    this.schedule()
  }

  /** What is being listened to is translated first. */
  setTime(time: number): void {
    this.time = time
  }

  retry(): void {
    this.update({ ...this.state, problem: null })
    this.schedule()
  }

  private schedule(): void {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      void this.work()
    }, SETTLE_MS)
  }

  private update(state: TranslatorState): void {
    this.state = state
    for (const listener of this.listeners) listener()
  }

  /** Untranslated lines from the current one on, then the earlier ones. */
  private nextBatch(): { from: number; count: number } | null {
    const isMissing = (line: Line) => !this.state.texts.has(lineKey(line))
    const current = Math.max(
      0,
      this.lines.findLastIndex((line) => line.start <= this.time)
    )
    const ahead = this.lines.findIndex(
      (line, index) => index >= current && isMissing(line)
    )
    const from = ahead === -1 ? this.lines.findIndex(isMissing) : ahead
    if (from === -1) return null
    let count = 1
    while (count < BATCH_LINES) {
      const line = this.lines[from + count]
      if (!(line && isMissing(line))) break
      count += 1
    }
    return { from, count }
  }

  private async work(): Promise<void> {
    const { target, round } = this
    if (this.working || !target) return
    const batch = this.nextBatch()
    if (!batch) return
    const { from, count } = batch
    const lines = this.lines.slice(from, from + count)
    const before = this.lines
      .slice(Math.max(0, from - CONTEXT_LINES), from)
      .map((line) => line.text)
    this.working = true
    let failed = false
    try {
      const translations = await translate(
        target,
        before,
        lines.map((line) => line.text)
      )
      if (round === this.round) await this.keep(lines, translations)
    } catch (error) {
      console.error("Translation failed:", error)
      failed = round === this.round
      if (failed) this.update({ ...this.state, problem: problemOf(error) })
    } finally {
      this.working = false
    }
    // After a failure, wait for new lines or for the reader to retry.
    if (!failed) await this.work()
  }

  private async keep(
    lines: readonly Line[],
    translations: readonly string[]
  ): Promise<void> {
    const texts = new Map(this.state.texts)
    for (const [index, line] of lines.entries()) {
      texts.set(lineKey(line), translations[index] ?? "")
    }
    this.update({ texts, problem: null })
    await chrome.storage.session.set({
      [storageKey(this.videoUrl)]: [...texts]
    })
  }
}
