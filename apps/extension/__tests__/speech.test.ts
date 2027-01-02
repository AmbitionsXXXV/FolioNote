import { describe, expect, it } from "vite-plus/test"

import { linesFromText, linesFromWords, wavFile } from "../src/panel/speech"

const RATE = 16_000

/** 16-bit samples: a tone for each `[seconds, loud]` stretch. */
function audio(stretches: [seconds: number, loud: boolean][]): Uint8Array {
  const samples = stretches.flatMap(([seconds, loud]) =>
    Array.from({ length: seconds * RATE }, (_, index) =>
      loud ? Math.round(Math.sin(index / 5) * 8000) : 0
    )
  )
  return new Uint8Array(Int16Array.from(samples).buffer)
}

describe("linesFromWords", () => {
  it("starts a line after a full stop and after a breath", () => {
    const lines = linesFromWords([
      { text: "はい", start: 0, end: 0.4 },
      { text: "。", start: 0.4, end: 0.4 },
      { text: "今日", start: 0.5, end: 0.9 },
      { text: "は", start: 0.9, end: 1 },
      { text: "散歩", start: 2.5, end: 3 }
    ])
    expect(lines).toEqual([
      { start: 0, end: 0.4, text: "はい。" },
      { start: 0.5, end: 1, text: "今日は" },
      { start: 2.5, end: 3, text: "散歩" }
    ])
  })

  it("keeps the space between Latin words only", () => {
    const [line] = linesFromWords([
      { text: "ONE", start: 0, end: 0.2 },
      { text: "OK", start: 0.2, end: 0.4 },
      { text: "です", start: 0.4, end: 0.6 }
    ])
    expect(line?.text).toBe("ONE OKです")
  })
})

describe("linesFromText", () => {
  it("puts the boundary of two sentences in the pause between them", () => {
    const samples = audio([
      [0.5, false],
      [2, true],
      [0.6, false],
      [2, true],
      [0.4, false]
    ])
    const lines = linesFromText(
      "今日はいい天気ですね。散歩に行きましょう。",
      samples
    )
    expect(lines.map((line) => line.text)).toEqual([
      "今日はいい天気ですね。",
      "散歩に行きましょう。"
    ])
    expect(lines[0]?.start).toBeCloseTo(0.5, 1)
    expect(lines[0]?.end).toBeCloseTo(2.5, 1)
    expect(lines[1]?.start).toBeCloseTo(3.1, 1)
    expect(lines[1]?.end).toBeCloseTo(5.1, 1)
  })

  it("keeps lines in order when there are more sentences than pauses", () => {
    const lines = linesFromText(
      "はい。ええ。そうです。うん。",
      audio([[1, true]])
    )
    expect(lines).toHaveLength(4)
    for (const [index, line] of lines.entries()) {
      expect(line.end).toBeGreaterThan(line.start)
      expect(line.start).toBeGreaterThanOrEqual(lines[index - 1]?.start ?? 0)
    }
  })

  it("has nothing to place without text or without sound", () => {
    expect(linesFromText("", audio([[1, true]]))).toEqual([])
    expect(linesFromText("はい。", audio([[1, false]]))).toEqual([])
  })
})

describe("wavFile", () => {
  it("writes a 16 kHz mono header before the samples", () => {
    const file = wavFile(new Uint8Array([1, 2, 3, 4]))
    const view = new DataView(file.buffer)
    expect(new TextDecoder().decode(file.subarray(0, 4))).toBe("RIFF")
    expect(new TextDecoder().decode(file.subarray(8, 16))).toBe("WAVEfmt ")
    expect(view.getUint32(24, true)).toBe(RATE)
    expect(view.getUint32(40, true)).toBe(4)
    expect([...file.subarray(44)]).toEqual([1, 2, 3, 4])
  })
})
