import { describe, expect, it } from "vite-plus/test"

import { findSavedLine, upgradeSaved } from "../src/panel/storage"
import type { SavedPassage } from "../src/panel/storage"
import { missingRanges, reachedEnd } from "../src/shared/timeline"

const videoUrl = "https://example.com/1"
const passage = (
  kind: SavedPassage["kind"],
  time: number,
  end: number
): SavedPassage => ({
  kind,
  id: `${kind}-${time}`,
  remoteId: null,
  videoUrl,
  videoTitle: "Podcast",
  time,
  end,
  lines: [],
  lineCount: 1
})

describe("missing parts of a video", () => {
  it("lists what was skipped, in order, and ignores the seams", () => {
    const heard = [
      { start: 60, end: 90 },
      { start: 0, end: 20 },
      { start: 20.4, end: 40 }
    ]
    expect(missingRanges(heard, 100)).toEqual([
      { start: 40, end: 60 },
      { start: 90, end: 100 }
    ])
    expect(missingRanges([{ start: 0.5, end: 99 }], 100)).toEqual([])
  })

  it("knows the end was reached even when parts were skipped", () => {
    expect(reachedEnd([{ start: 80, end: 99 }], 100)).toBe(true)
    expect(reachedEnd([{ start: 0, end: 80 }], 100)).toBe(false)
    expect(reachedEnd([{ start: 0, end: 80 }], 0)).toBe(false)
  })
})

describe("saved lines", () => {
  it("prefers the line on its own over the dialogue around it", () => {
    const dialogue = passage("dialogue", 10, 30)
    const line = passage("line", 20, 23)
    const saved = [dialogue, line, passage("whole", 0, 100)]
    expect(findSavedLine(saved, videoUrl, 20.3)).toBe(line)
    expect(findSavedLine(saved, videoUrl, 25)).toBe(dialogue)
    expect(findSavedLine(saved, videoUrl, 30)).toBeUndefined()
    expect(findSavedLine(saved, "https://example.com/2", 20)).toBeUndefined()
  })

  it("takes over lines kept by the first version", () => {
    const [line] = upgradeSaved([
      {
        kind: "line",
        id: "a",
        videoUrl,
        videoTitle: "Podcast",
        time: 1.5,
        text: "はい"
      }
    ])
    expect(line).toEqual({
      ...passage("line", 1.5, 1.5),
      id: "a",
      lines: [{ startMs: 1500, endMs: 1500, text: "はい" }]
    })
    expect(line && upgradeSaved([line])).toEqual([line])
  })
})
