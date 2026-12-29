import { describe, expect, it } from "vite-plus/test"

import {
  activeLineIndex,
  allLines,
  heardRanges,
  placeInVideo,
  replaceChunk
} from "../src/panel/transcript"
import type { TranscriptChunk } from "../src/panel/transcript"

const chunk = (
  key: string,
  start: number,
  end: number,
  partial = false
): TranscriptChunk => ({
  key,
  start,
  end,
  partial,
  lines: [{ start, end, text: key }],
  turns: []
})

describe("transcript", () => {
  it("places lines in video time at any speed", () => {
    const anchors = [
      { sample: 0, time: 100 },
      { sample: 64_000, time: 103 }
    ]
    expect(
      placeInVideo({ anchors }, [{ start: 2, end: 4, text: "あ" }])
    ).toEqual([{ start: 101.5, end: 103, text: "あ" }])
  })

  it("replaces a paused chunk and keeps video order", () => {
    let chunks = replaceChunk([], chunk("b", 10, 12, true))
    chunks = replaceChunk(chunks, chunk("a", 0, 10))
    expect(heardRanges(chunks)).toEqual([{ start: 0, end: 10 }])
    chunks = replaceChunk(chunks, chunk("b", 10, 18))
    expect(allLines(chunks).map((line) => line.end)).toEqual([10, 18])
    expect(heardRanges(chunks)).toEqual([{ start: 0, end: 18 }])
  })

  it("finds the line at a time", () => {
    const lines = allLines([chunk("a", 1, 2), chunk("b", 4, 5)])
    expect(activeLineIndex(lines, 0.5)).toBe(-1)
    expect(activeLineIndex(lines, 3)).toBe(0)
    expect(activeLineIndex(lines, 3.99)).toBe(1)
  })
})
