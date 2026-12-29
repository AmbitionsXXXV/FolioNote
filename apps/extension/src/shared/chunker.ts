import type { AudioChunk } from "./protocol"
import { SPEECH_SAMPLE_RATE } from "./resampler"
import { timeAtSample } from "./timeline"
import type { TimeAnchor } from "./timeline"

/** Long enough for Whisper to have context, short enough to follow along. */
const MIN_CHUNK_SECONDS = 6
const MAX_CHUNK_SECONDS = 20
/** Shorter leftovers (a seek right after another) carry no usable speech. */
const MIN_FLUSH_SECONDS = 0.8
const FRAME_SAMPLES = SPEECH_SAMPLE_RATE / 50
const PAUSE_FRAMES = 15
/** Where to look for the least bad cut when nobody stops talking. */
const CUT_SEARCH_FRAMES = 250
const SILENCE_FLOOR = 0.003
const SILENCE_SHARE_OF_PEAK = 0.08
const ANCHOR_INTERVAL_SAMPLES = SPEECH_SAMPLE_RATE / 4
const BASE64_BLOCK = 0x80_00

export function encodePcm(samples: Float32Array): string {
  const pcm = new DataView(new ArrayBuffer(samples.length * 2))
  for (const [index, sample] of samples.entries()) {
    const clipped = Math.max(-1, Math.min(1, sample))
    pcm.setInt16(index * 2, Math.round(clipped * 0x7f_ff), true)
  }
  const bytes = new Uint8Array(pcm.buffer)
  let binary = ""
  for (let start = 0; start < bytes.length; start += BASE64_BLOCK) {
    binary += String.fromCodePoint(
      ...bytes.subarray(start, start + BASE64_BLOCK)
    )
  }
  return btoa(binary)
}

/**
 * Collects 16 kHz audio and cuts it into chunks at pauses in speech, so no
 * word is split between two recognition passes unless someone talks for 20 s
 * without a breath.
 */
export class Chunker {
  private samples = new Float32Array(MAX_CHUNK_SECONDS * SPEECH_SAMPLE_RATE * 2)
  private length = 0
  private levels: number[] = []
  private anchors: TimeAnchor[] = []
  private id = 1

  /** `time` is where the video stands now, after the last of these samples. */
  push(input: Float32Array, time: number, rate: number): AudioChunk | null {
    if (input.length === 0) return null
    if (this.anchors.length === 0) {
      const seconds = input.length / SPEECH_SAMPLE_RATE
      this.anchors.push({ sample: 0, time: Math.max(0, time - seconds * rate) })
    }
    this.samples.set(input, this.length)
    this.length += input.length
    const lastAnchor = this.anchors.at(-1)
    if (
      !lastAnchor ||
      this.length - lastAnchor.sample >= ANCHOR_INTERVAL_SAMPLES
    ) {
      this.anchors.push({ sample: this.length, time })
    }
    this.tailTime = time
    this.measure()

    const seconds = this.length / SPEECH_SAMPLE_RATE
    if (seconds >= MIN_CHUNK_SECONDS && this.endsInPause()) {
      return this.cut(this.length)
    }
    if (seconds >= MAX_CHUNK_SECONDS) return this.cut(this.quietestCut())
    return null
  }

  /** What has been heard so far, without ending the chunk (playback paused). */
  peek(): AudioChunk | null {
    if (this.length < MIN_FLUSH_SECONDS * SPEECH_SAMPLE_RATE) return null
    return this.build(this.length, true)
  }

  /** Ends the chunk where it stands (the video jumped somewhere else). */
  flush(): AudioChunk | null {
    if (this.length < MIN_FLUSH_SECONDS * SPEECH_SAMPLE_RATE) {
      this.reset()
      return null
    }
    return this.cut(this.length)
  }

  private tailTime = 0

  private measure(): void {
    while ((this.levels.length + 1) * FRAME_SAMPLES <= this.length) {
      const start = this.levels.length * FRAME_SAMPLES
      let energy = 0
      for (let index = start; index < start + FRAME_SAMPLES; index++) {
        energy += (this.samples[index] ?? 0) ** 2
      }
      this.levels.push(Math.sqrt(energy / FRAME_SAMPLES))
    }
  }

  private peak(): number {
    let peak = 0
    for (const level of this.levels) peak = Math.max(peak, level)
    return peak
  }

  private endsInPause(): boolean {
    const threshold = Math.max(
      SILENCE_FLOOR,
      this.peak() * SILENCE_SHARE_OF_PEAK
    )
    return this.levels.slice(-PAUSE_FRAMES).every((level) => level < threshold)
  }

  private quietestCut(): number {
    const from = Math.max(0, this.levels.length - CUT_SEARCH_FRAMES)
    let best = this.levels.length - 1
    for (let index = from; index < this.levels.length; index++) {
      if ((this.levels[index] ?? 0) < (this.levels[best] ?? 0)) best = index
    }
    return (best + 1) * FRAME_SAMPLES
  }

  private anchorsUntil(sample: number): TimeAnchor[] {
    const all = [...this.anchors, { sample: this.length, time: this.tailTime }]
    return [
      ...this.anchors.filter((anchor) => anchor.sample < sample),
      { sample, time: timeAtSample(all, sample) }
    ]
  }

  private build(length: number, partial: boolean): AudioChunk {
    const anchors = this.anchorsUntil(length)
    const silent = this.peak() < SILENCE_FLOOR
    return {
      id: this.id,
      start: timeAtSample(anchors, 0),
      end: timeAtSample(anchors, length),
      partial,
      silent,
      anchors,
      pcm: silent ? "" : encodePcm(this.samples.subarray(0, length))
    }
  }

  private cut(length: number): AudioChunk {
    const chunk = this.build(length, false)
    const rest = this.samples.slice(length, this.length)
    const restAnchors = this.anchors
      .filter((anchor) => anchor.sample > length)
      .map((anchor) => ({ ...anchor, sample: anchor.sample - length }))
    this.reset()
    if (rest.length > 0) {
      this.samples.set(rest)
      this.length = rest.length
      this.anchors = [{ sample: 0, time: chunk.end }, ...restAnchors]
      this.measure()
    }
    return chunk
  }

  private reset(): void {
    this.length = 0
    this.levels = []
    this.anchors = []
    this.id += 1
  }
}
