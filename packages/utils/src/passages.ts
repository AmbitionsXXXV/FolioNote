import { formatCueTime } from "./subtitles"

interface PassageTimes {
  kind: "line" | "dialogue" | "whole"
  startMs: number
  endMs: number
  durationMs: number | null
  coveredMs: number | null
  lineCount: number
}

/** Pauses between recognized stretches; less than this missing is "all of it". */
const COMPLETE_TOLERANCE_MS = 3000

/** Where in the video, and how much: `0:53–1:11 · 4 句`, `42:10 · 612 句`. */
export function passageMeta(
  passage: PassageTimes,
  words: {
    lineCount: (count: number) => string
    /** For a whole piece that stops short: how much of it there is. */
    covered: (time: string) => string
  }
): string {
  const lineCount = words.lineCount(passage.lineCount)
  if (passage.kind === "whole") {
    const durationMs = passage.durationMs ?? passage.endMs
    const coveredMs = passage.coveredMs ?? durationMs
    const isComplete = coveredMs >= durationMs - COMPLETE_TOLERANCE_MS
    const amount = isComplete
      ? lineCount
      : words.covered(formatCueTime(coveredMs))
    return `${formatCueTime(durationMs)} · ${amount}`
  }
  const start = formatCueTime(passage.startMs)
  const end = formatCueTime(passage.endMs)
  const range = start === end ? start : `${start}–${end}`
  return passage.kind === "line" ? range : `${range} · ${lineCount}`
}
