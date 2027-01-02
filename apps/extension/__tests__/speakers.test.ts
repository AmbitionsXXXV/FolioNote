import { describe, expect, it } from "vite-plus/test"

import type { NameRule } from "../src/panel/names"
import {
  groupTurns,
  rememberVoice,
  speakersOfLines
} from "../src/panel/speakers"
import type { Turn, Voice } from "../src/panel/speakers"

const unit = (values: number[]): Voice => {
  const size = Math.hypot(...values)
  return values.map((value) => value / size)
}
/** Three people; `off` makes one turn sound a little different. */
const VOICES = { a: [1, 0, 0, 0], b: [0, 1, 0, 0], c: [0, 0, 1, 0] }
const turn = (
  person: keyof typeof VOICES,
  start: number,
  end: number,
  off = 0.3
): Turn => ({
  start,
  end,
  voice: unit(
    VOICES[person].map((value, index) => value + (index === 3 ? off : 0))
  )
})
const line = (start: number, end: number) => ({ start, end, text: "" })
const rule = (id: string, name: string): NameRule => ({
  id,
  name,
  heardAs: [],
  nicknames: []
})

describe("telling speakers apart", () => {
  const turns = [
    turn("a", 0, 6),
    turn("b", 6, 12, 0.1),
    turn("a", 12, 15, 0.5),
    // Too short to count as someone new; closest to b.
    turn("b", 15, 15.4, 0.9),
    turn("c", 16, 24)
  ]
  const lines = [
    line(0, 6),
    line(6, 12),
    line(12, 15),
    line(16, 24),
    line(30, 32)
  ]
  const groups = groupTurns(turns)
  const labels = (known: Parameters<typeof speakersOfLines>[3]) =>
    lines.map(
      ({ start }) =>
        speakersOfLines(
          lines,
          groups,
          [rule("taka", "Taka"), rule("toru", "Toru")],
          known
        ).get(start)?.label
    )

  it("joins turns with the same voice and gives short ones to the closest", () => {
    expect(
      groups.map((group) =>
        group.turns.map(({ start }) => start).toSorted((a, b) => a - b)
      )
    ).toEqual([[0, 12], [16], [6, 15]])
  })

  it("numbers strangers in the order they are heard", () => {
    expect(labels({})).toEqual([
      "说话人 1",
      "说话人 2",
      "说话人 1",
      "说话人 3",
      undefined
    ])
  })

  it("uses the name once a voice is known, and lets it be corrected", () => {
    const voice = groupTurns([turn("b", 0, 9)])[0]?.voice ?? []
    const known = rememberVoice({}, "toru", voice)
    expect(labels(known)).toEqual([
      "说话人 1",
      "Toru",
      "说话人 1",
      "说话人 3",
      undefined
    ])
    const corrected = rememberVoice(known, "taka", voice)
    expect(labels(corrected)[1]).toBe("Taka")
    expect(corrected.toru).toEqual([])
  })

  it("keeps up with a whole episode", () => {
    const people = ["a", "b", "c"] as const
    const many = Array.from({ length: 1000 }, (_, index) => ({
      start: index * 2,
      end: index * 2 + 2,
      voice: unit(
        Array.from(
          { length: 192 },
          (__, part) =>
            Math.sin(index * 13.7 + part * 7.1) * 0.05 +
            (part === people.indexOf(people[index % 3] ?? "a") ? 1 : 0)
        )
      )
    }))
    expect(groupTurns(many)).toHaveLength(3)
  })
})
