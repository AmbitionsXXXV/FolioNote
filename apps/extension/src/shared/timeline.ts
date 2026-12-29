/** A half-open stretch of the video, in seconds. */
export interface TimeRange {
  start: number
  end: number
}

/** "Sample number `sample` was playing when the video stood at `time`." */
export interface TimeAnchor {
  sample: number
  time: number
}

/**
 * Video time of a sample. Playback speed and stalls change how much video time
 * one second of captured audio covers, so times are read off the anchors
 * instead of being computed from the sample rate.
 */
export function timeAtSample(
  anchors: readonly TimeAnchor[],
  sample: number
): number {
  const [first] = anchors
  const last = anchors.at(-1)
  if (!(first && last)) throw new Error("A chunk needs at least one anchor")
  if (sample <= first.sample) return first.time
  if (sample >= last.sample) return last.time
  const nextIndex = anchors.findIndex((anchor) => anchor.sample >= sample)
  const next = anchors[nextIndex]
  const previous = anchors[nextIndex - 1]
  if (!(next && previous)) return last.time
  const share =
    (sample - previous.sample) / (next.sample - previous.sample || 1)
  return previous.time + share * (next.time - previous.time)
}

/** Rounding and seek precision; smaller gaps than this aren't worth a pass. */
const JOIN_GAP_SECONDS = 0.05

export function mergeRanges(ranges: readonly TimeRange[]): TimeRange[] {
  const sorted = [...ranges].sort((a, b) => a.start - b.start)
  const merged: TimeRange[] = []
  for (const range of sorted) {
    const previous = merged.at(-1)
    if (previous && range.start <= previous.end + JOIN_GAP_SECONDS) {
      previous.end = Math.max(previous.end, range.end)
    } else {
      merged.push({ start: range.start, end: range.end })
    }
  }
  return merged
}

export const isCovered = (
  ranges: readonly TimeRange[],
  time: number
): boolean => ranges.some((range) => time >= range.start && time < range.end)
