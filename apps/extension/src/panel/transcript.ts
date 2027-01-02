import type { AudioChunk } from "../shared/protocol"
import { SPEECH_SAMPLE_RATE } from "../shared/resampler"
import { mergeRanges, timeAtSample } from "../shared/timeline"
import type { TimeRange } from "../shared/timeline"
import type { Turn } from "./speakers"

/** One recognized line in video time, with the names as Whisper heard them. */
export interface TranscriptLine extends TimeRange {
  text: string
}

export interface TranscriptChunk extends TimeRange {
  /** Unique per page visit; a later chunk with the same key replaces this one. */
  key: string
  partial: boolean
  lines: TranscriptLine[]
  /** Who sounds how, when; empty without the program that tells voices apart. */
  turns: Turn[]
}

/** Absorbs the rounding left after a jump to a line's exact start. */
const ACTIVE_TOLERANCE_SECONDS = 0.02

/** From seconds into the chunk to seconds into the video. */
export function placeInVideo<Item extends TimeRange>(
  chunk: Pick<AudioChunk, "anchors">,
  items: readonly Item[]
): Item[] {
  const videoTime = (seconds: number) =>
    timeAtSample(chunk.anchors, seconds * SPEECH_SAMPLE_RATE)
  return items.map((item) => ({
    ...item,
    start: videoTime(item.start),
    end: videoTime(item.end)
  }))
}

export const replaceChunk = (
  chunks: readonly TranscriptChunk[],
  chunk: TranscriptChunk
): TranscriptChunk[] =>
  [...chunks.filter((existing) => existing.key !== chunk.key), chunk].toSorted(
    (a, b) => a.start - b.start
  )

export const allLines = (
  chunks: readonly TranscriptChunk[]
): TranscriptLine[] =>
  chunks.flatMap((chunk) => chunk.lines).toSorted((a, b) => a.start - b.start)

export const allTurns = (chunks: readonly TranscriptChunk[]): Turn[] =>
  chunks.flatMap((chunk) => chunk.turns)

/** Stretches that never need recognizing again; partial ones still do. */
export const heardRanges = (chunks: readonly TranscriptChunk[]): TimeRange[] =>
  mergeRanges(chunks.filter((chunk) => !chunk.partial))

/** The line being spoken, or the last one before `time`; -1 before the first. */
export function activeLineIndex(
  lines: readonly TranscriptLine[],
  time: number
): number {
  return lines.findLastIndex(
    (line) => line.start <= time + ACTIVE_TOLERANCE_SECONDS
  )
}
