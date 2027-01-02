import { SPEECH_SAMPLE_RATE } from "../shared/resampler"

/** One recognized line, in seconds from the start of its chunk. */
export interface RecognizedLine {
  start: number
  end: number
  text: string
}

export interface TimedWord {
  text: string
  start: number
  end: number
}

const WAV_HEADER_BYTES = 44
const BYTES_PER_SAMPLE = 2

/** The chunk's raw samples as a file that speech services accept. */
export function wavFile(samples: Uint8Array): Uint8Array<ArrayBuffer> {
  const file = new Uint8Array(WAV_HEADER_BYTES + samples.length)
  const view = new DataView(file.buffer)
  const text = (offset: number, value: string) => {
    for (const [index, char] of [...value].entries()) {
      view.setUint8(offset + index, char.codePointAt(0) ?? 0)
    }
  }
  text(0, "RIFF")
  view.setUint32(4, WAV_HEADER_BYTES - 8 + samples.length, true)
  text(8, "WAVEfmt ")
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, SPEECH_SAMPLE_RATE, true)
  view.setUint32(28, SPEECH_SAMPLE_RATE * BYTES_PER_SAMPLE, true)
  view.setUint16(32, BYTES_PER_SAMPLE, true)
  view.setUint16(34, 8 * BYTES_PER_SAMPLE, true)
  text(36, "data")
  view.setUint32(40, samples.length, true)
  file.set(samples, WAV_HEADER_BYTES)
  return file
}

const SENTENCE_END = /[。！？!?]$/u
/** A breath this long starts a new line even without a full stop. */
const LINE_GAP_SECONDS = 0.8
const MAX_LINE_CHARS = 48
const LATIN = /[\p{Script=Latin}\d]/u

/** Latin words need the space that Japanese ones don't. */
const joinWords = (text: string, word: string): string =>
  LATIN.test(text.at(-1) ?? "") && LATIN.test(word[0] ?? "")
    ? `${text} ${word}`
    : text + word

export function linesFromWords(words: readonly TimedWord[]): RecognizedLine[] {
  const lines: RecognizedLine[] = []
  let line: RecognizedLine | null = null
  for (const word of words) {
    const text = word.text.trim()
    if (!text) continue
    if (
      !line ||
      SENTENCE_END.test(line.text) ||
      word.start - line.end >= LINE_GAP_SECONDS ||
      line.text.length + text.length > MAX_LINE_CHARS
    ) {
      line = { start: word.start, end: word.end, text }
      lines.push(line)
    } else {
      line.text = joinWords(line.text, text)
      line.end = Math.max(line.end, word.end)
    }
  }
  return lines
}

const SENTENCES = /[^。！？!?]+[。！？!?]*/gu
const SILENT_SIGNS = /[\s、。！？!?「」『』…・,.]/gu
const FRAME_SAMPLES = SPEECH_SAMPLE_RATE / 50
const FRAME_SECONDS = FRAME_SAMPLES / SPEECH_SAMPLE_RATE
const VOICE_FLOOR = 0.003
const VOICE_SHARE_OF_PEAK = 0.08
const PAUSE_FRAMES = 8
const SNAP_FRAMES = 60

function voicedFrames(samples: Uint8Array): boolean[] {
  const view = new DataView(samples.buffer, samples.byteOffset, samples.length)
  const count = Math.floor(samples.length / BYTES_PER_SAMPLE / FRAME_SAMPLES)
  const levels = Array.from({ length: count }, (_, frame) => {
    let energy = 0
    for (let index = 0; index < FRAME_SAMPLES; index++) {
      const at = (frame * FRAME_SAMPLES + index) * BYTES_PER_SAMPLE
      energy += (view.getInt16(at, true) / 0x80_00) ** 2
    }
    return Math.sqrt(energy / FRAME_SAMPLES)
  })
  const peak = levels.reduce((most, level) => Math.max(most, level), 0)
  const threshold = Math.max(VOICE_FLOOR, peak * VOICE_SHARE_OF_PEAK)
  return levels.map((level) => level >= threshold)
}

/** Middles of the pauses between stretches of speech, in frames. */
function pauseMiddles(voiced: readonly boolean[]): number[] {
  const middles: number[] = []
  let from = -1
  for (const [frame, isVoiced] of voiced.entries()) {
    if (!isVoiced) {
      if (from === -1) from = frame
      continue
    }
    if (from > 0 && frame - from >= PAUSE_FRAMES) {
      middles.push(Math.round((from + frame) / 2))
    }
    from = -1
  }
  return middles
}

/**
 * Places text that came without times. Each sentence gets speech in proportion
 * to its length, and a boundary moves to a pause if there is one close by, so
 * these times are estimates.
 */
export function linesFromText(
  text: string,
  samples: Uint8Array
): RecognizedLine[] {
  const sentences = (text.match(SENTENCES) ?? [])
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.replace(SILENT_SIGNS, "") !== "")
  if (sentences.length === 0) return []
  const voiced = voicedFrames(samples)
  const voicedAt = voiced.flatMap((isVoiced, frame) =>
    isVoiced ? [frame] : []
  )
  const firstVoiced = voicedAt[0]
  if (firstVoiced === undefined) return []

  const weights = sentences.map(
    (sentence) => sentence.replace(SILENT_SIGNS, "").length
  )
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  const pauses = pauseMiddles(voiced)
  const cuts = [firstVoiced]
  let spoken = 0
  for (const weight of weights.slice(0, -1)) {
    spoken += weight
    const share = Math.floor((spoken / total) * voicedAt.length)
    const guess = voicedAt[share] ?? voiced.length
    const previous = cuts.at(-1) ?? 0
    const nearest = pauses
      .filter(
        (pause) => pause > previous && Math.abs(pause - guess) <= SNAP_FRAMES
      )
      .toSorted((a, b) => Math.abs(a - guess) - Math.abs(b - guess))[0]
    cuts.push(Math.max(previous + 1, nearest ?? guess))
  }
  const lastEnd = (voicedAt.at(-1) ?? 0) + 1
  return sentences.map((sentence, index) => {
    const from = cuts[index] ?? firstVoiced
    const until = cuts[index + 1] ?? Math.max(lastEnd, from + 1)
    const inside = voicedAt.filter((frame) => frame >= from && frame < until)
    return {
      start: (inside[0] ?? from) * FRAME_SECONDS,
      end: ((inside.at(-1) ?? until - 1) + 1) * FRAME_SECONDS,
      text: sentence
    }
  })
}
