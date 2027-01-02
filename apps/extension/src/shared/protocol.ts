import type { TimeAnchor, TimeRange } from "./timeline"

export const PANEL_PORT = "folionote-listen"

export interface AudioChunk {
  /** A partial chunk is sent again, longer, under the same id. */
  id: number
  start: number
  end: number
  partial: boolean
  /** Nothing audible: counts as heard but needs no recognition. */
  silent: boolean
  anchors: TimeAnchor[]
  /** 16 kHz mono signed 16-bit little-endian samples. */
  pcm: string
}

/**
 * What the page should do when playback reaches the end of a line. It runs in
 * the page because a round trip to the panel would overshoot into the next one.
 */
export interface LineStop extends TimeRange {
  mode: "loop" | "pause"
}

export type PageMessage =
  | { type: "video"; found: boolean; title: string }
  | {
      type: "time"
      time: number
      /** 0 while the page doesn't know it. */
      duration: number
      paused: boolean
      rate: number
    }
  | { type: "audio"; chunk: AudioChunk }
  | { type: "capture-failed"; message: string }

export type PanelMessage =
  | { type: "play" }
  | { type: "pause" }
  | { type: "seek"; time: number; play: boolean }
  | { type: "rate"; rate: number }
  | { type: "line-stop"; stop: LineStop | null }
  /** On a first listen no line ends are known yet: stop where speech pauses. */
  | { type: "pause-at-breaks"; on: boolean }
  | { type: "covered"; ranges: TimeRange[] }
