import { describe, expect, it } from "vite-plus/test"

import { passageMeta } from "../src/passages"

const words = {
  lineCount: (count: number) => `${count} lines`,
  covered: (time: string) => `${time} saved`
}
const passage = {
  startMs: 53_000,
  endMs: 71_000,
  durationMs: null,
  coveredMs: null,
  lineCount: 4
}

describe("passageMeta", () => {
  it("shows the range, and the size of a dialogue", () => {
    expect(passageMeta({ ...passage, kind: "dialogue" }, words)).toBe(
      "0:53–1:11 · 4 lines"
    )
    expect(passageMeta({ ...passage, kind: "line" }, words)).toBe("0:53–1:11")
    // Lines from the first version of the extension have no end.
    expect(
      passageMeta({ ...passage, endMs: 53_000, kind: "line" }, words)
    ).toBe("0:53")
  })

  it("tells a complete whole piece from a partial one", () => {
    const whole = { ...passage, kind: "whole" as const, durationMs: 2_530_000 }
    expect(passageMeta({ ...whole, coveredMs: 2_528_000 }, words)).toBe(
      "42:10 · 4 lines"
    )
    expect(passageMeta({ ...whole, coveredMs: 1_290_000 }, words)).toBe(
      "42:10 · 21:30 saved"
    )
  })
})
