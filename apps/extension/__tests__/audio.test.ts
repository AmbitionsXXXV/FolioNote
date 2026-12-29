import { describe, expect, it } from "vite-plus/test"

import { Chunker, encodePcm } from "../src/shared/chunker"
import type { AudioChunk } from "../src/shared/protocol"
import { Resampler } from "../src/shared/resampler"
import { isCovered, mergeRanges, timeAtSample } from "../src/shared/timeline"

const RATE = 16_000
const BLOCK = 160

const tone = (samples: number, hz: number, rate: number) =>
  Float32Array.from(
    { length: samples },
    (_, index) => 0.5 * Math.sin((2 * Math.PI * hz * index) / rate)
  )

const rms = (samples: Float32Array) =>
  Math.sqrt(
    samples.reduce((sum, value) => sum + value ** 2, 0) / samples.length
  )

/** Plays loud and quiet stretches into the chunker, 10 ms at a time. */
function play(
  chunker: Chunker,
  parts: { seconds: number; loud: boolean }[],
  { from = 0, rate = 1 } = {}
): { chunks: AudioChunk[]; time: number } {
  const chunks: AudioChunk[] = []
  let time = from
  for (const part of parts) {
    for (let block = 0; block < (part.seconds * RATE) / BLOCK; block++) {
      time += (BLOCK / RATE) * rate
      const samples = part.loud
        ? tone(BLOCK, 440, RATE)
        : new Float32Array(BLOCK)
      const chunk = chunker.push(samples, time, rate)
      if (chunk) chunks.push(chunk)
    }
  }
  return { chunks, time }
}

describe("Resampler", () => {
  it("keeps speech frequencies and drops what 16 kHz can't hold", () => {
    const speech = new Resampler(48_000).push(tone(48_000, 1000, 48_000))
    expect(speech.length).toBeGreaterThan(15_900)
    expect(rms(speech.subarray(100))).toBeCloseTo(0.354, 1)
    const hiss = new Resampler(48_000).push(tone(48_000, 12_000, 48_000))
    expect(rms(hiss.subarray(100))).toBeLessThan(0.01)
  })

  it("gives the same samples whether fed at once or in blocks", () => {
    const input = tone(44_100, 700, 44_100)
    const whole = new Resampler(44_100).push(input)
    const streaming = new Resampler(44_100)
    const parts: number[] = []
    for (let start = 0; start < input.length; start += 441) {
      parts.push(...streaming.push(input.subarray(start, start + 441)))
    }
    expect(parts.length).toBe(whole.length)
    expect(parts[5000]).toBeCloseTo(whole[5000] ?? 0, 4)
  })
})

describe("Chunker", () => {
  it("cuts at the first pause after six seconds", () => {
    const { chunks } = play(new Chunker(), [
      { seconds: 3, loud: true },
      { seconds: 0.5, loud: false },
      { seconds: 4, loud: true },
      { seconds: 0.5, loud: false }
    ])
    expect(chunks).toHaveLength(1)
    expect(chunks[0]?.start).toBeCloseTo(0, 1)
    expect(chunks[0]?.end).toBeCloseTo(7.8, 1)
  })

  it("cuts long speech and loses nothing between chunks", () => {
    const { chunks } = play(new Chunker(), [{ seconds: 45, loud: true }])
    expect(chunks.length).toBeGreaterThanOrEqual(2)
    expect(chunks[1]?.start).toBeCloseTo(chunks[0]?.end ?? -1, 5)
  })

  it("follows the playback speed", () => {
    const chunker = new Chunker()
    play(chunker, [{ seconds: 4, loud: true }], { from: 100, rate: 0.75 })
    const chunk = chunker.flush()
    expect(chunk?.start).toBeCloseTo(100, 2)
    expect(chunk?.end).toBeCloseTo(103, 2)
    expect(timeAtSample(chunk?.anchors ?? [], 2 * RATE)).toBeCloseTo(101.5, 1)
  })

  it("sends a paused chunk again under the same id once it is complete", () => {
    const chunker = new Chunker()
    play(chunker, [{ seconds: 2, loud: true }])
    const partial = chunker.peek()
    play(chunker, [{ seconds: 2, loud: true }], { from: 2 })
    const complete = chunker.flush()
    expect(partial?.partial).toBe(true)
    expect(complete?.partial).toBe(false)
    expect(complete?.id).toBe(partial?.id)
    expect(complete?.end).toBeCloseTo(4, 2)
  })

  it("marks silence and drops scraps", () => {
    const { chunks } = play(new Chunker(), [{ seconds: 6.1, loud: false }])
    expect(chunks[0]?.silent).toBe(true)
    expect(chunks[0]?.pcm).toBe("")
    const scraps = new Chunker()
    play(scraps, [{ seconds: 0.3, loud: true }])
    expect(scraps.flush()).toBeNull()
  })
})

describe("time ranges", () => {
  it("joins ranges that touch", () => {
    const merged = mergeRanges([
      { start: 5, end: 8 },
      { start: 0, end: 5 },
      { start: 9, end: 10 }
    ])
    expect(merged).toEqual([
      { start: 0, end: 8 },
      { start: 9, end: 10 }
    ])
    expect(isCovered(merged, 8.5)).toBe(false)
    expect(isCovered(merged, 5)).toBe(true)
  })

  it("encodes little-endian 16-bit samples", () => {
    const bytes = [...atob(encodePcm(Float32Array.from([0, 1, -2])))].map(
      (char) => char.codePointAt(0)
    )
    expect(bytes).toEqual([0, 0, 0xff, 0x7f, 0x01, 0x80])
  })
})
