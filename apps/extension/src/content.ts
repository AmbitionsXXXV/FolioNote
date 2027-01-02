import { Chunker } from "./shared/chunker"
import { PANEL_PORT } from "./shared/protocol"
import type { LineStop, PageMessage, PanelMessage } from "./shared/protocol"
import { Resampler } from "./shared/resampler"
import { isCovered, mergeRanges } from "./shared/timeline"
import type { TimeRange } from "./shared/timeline"

const TICK_MS = 30
const TIME_REPORT_MS = 90
/** Stop just before the line ends so the next one never starts sounding. */
const PAUSE_LEAD_SECONDS = 0.06
/** On a first listen a line can arrive after it was spoken: too late to pause. */
const PAUSE_LATE_SECONDS = 0.3
const TITLE_SEPARATOR = /\s*[|｜]\s*/

// Chrome-only APIs that TypeScript's DOM library doesn't describe.
type CapturableVideo = HTMLVideoElement & { captureStream(): MediaStream }
declare const MediaStreamTrackProcessor: new (init: {
  track: MediaStreamTrack
}) => { readonly readable: ReadableStream<AudioData> }

function findVideo(): CapturableVideo | null {
  let largest: HTMLVideoElement | null = null
  let largestArea = 0
  for (const video of document.querySelectorAll("video")) {
    const { width, height } = video.getBoundingClientRect()
    if (width * height > largestArea) {
      largest = video
      largestArea = width * height
    }
  }
  return largest as CapturableVideo | null
}

const pageTitle = (): string =>
  document.title.split(TITLE_SEPARATOR)[0]?.trim() || document.title

function monoSamples(data: AudioData): Float32Array {
  const mono = new Float32Array(data.numberOfFrames)
  const channel = new Float32Array(data.numberOfFrames)
  for (let plane = 0; plane < data.numberOfChannels; plane++) {
    data.copyTo(channel, { planeIndex: plane, format: "f32-planar" })
    for (const [index, sample] of channel.entries()) {
      mono[index] = (mono[index] ?? 0) + sample / data.numberOfChannels
    }
  }
  return mono
}

/** One open panel. Listening starts and ends with it; nothing is written to disk. */
class PageSession {
  private readonly port: chrome.runtime.Port
  private video: CapturableVideo | null = null
  private videoEvents = new AbortController()
  private capture = new AbortController()
  private chunker = new Chunker()
  private heard: TimeRange[] = []
  private stop: LineStop | null = null
  private pausedForStop = false
  private pauseAtBreaks = false
  private reportedAt = 0
  private timer: ReturnType<typeof setInterval> | undefined

  constructor(port: chrome.runtime.Port) {
    this.port = port
  }

  start(): void {
    this.port.onMessage.addListener((message: PanelMessage) =>
      this.receive(message)
    )
    this.port.onDisconnect.addListener(() => this.close())
    this.timer = setInterval(() => this.tick(), TICK_MS)
    this.attach(findVideo())
  }

  private send(message: PageMessage): void {
    // eslint-disable-next-line unicorn/require-post-message-target-origin -- a port's postMessage takes no targetOrigin
    this.port.postMessage(message)
  }

  private close(): void {
    clearInterval(this.timer)
    this.videoEvents.abort()
    this.capture.abort()
  }

  private attach(video: CapturableVideo | null): void {
    this.videoEvents.abort()
    this.capture.abort()
    this.videoEvents = new AbortController()
    this.video = video
    this.send({ type: "video", found: video !== null, title: pageTitle() })
    if (!video) return

    const { signal } = this.videoEvents
    const report = () => this.reportTime()
    for (const event of ["play", "ratechange", "seeked"]) {
      video.addEventListener(event, report, { signal })
    }
    video.addEventListener(
      "pause",
      () => {
        report()
        // Pausing to read is the point of this tool: show what was just said
        // now, and replace it with the full chunk once playback goes on.
        this.sendChunk(this.chunker.peek())
      },
      { signal }
    )
    for (const event of ["seeking", "ended"]) {
      video.addEventListener(
        event,
        () => this.sendChunk(this.chunker.flush()),
        { signal }
      )
    }
    // A new source ends the old audio track, so capture starts over with it.
    video.addEventListener("loadeddata", () => this.startCapture(), { signal })
    report()
    this.startCapture()
  }

  private startCapture(): void {
    this.capture.abort()
    this.capture = new AbortController()
    this.chunker.flush()
    const { video } = this
    const { signal } = this.capture
    if (!video) return
    try {
      const stream = video.captureStream()
      let reading = false
      const read = () => {
        const [track] = stream.getAudioTracks()
        // "addtrack" also fires for a track that was there from the start.
        if (!track || reading) return
        reading = true
        void this.readAudio(video, track, signal)
      }
      read()
      // Before the first frame has loaded the stream has no tracks yet.
      stream.addEventListener("addtrack", read, { signal })
    } catch (error) {
      this.send({ type: "capture-failed", message: String(error) })
    }
  }

  private async readAudio(
    video: HTMLVideoElement,
    track: MediaStreamTrack,
    signal: AbortSignal
  ): Promise<void> {
    const reader = new MediaStreamTrackProcessor({ track }).readable.getReader()
    signal.addEventListener("abort", () => {
      void reader.cancel()
      track.stop()
    })
    let resampler: Resampler | null = null
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done || signal.aborted) return
        resampler ??= new Resampler(value.sampleRate)
        const samples = resampler.push(monoSamples(value))
        value.close()
        this.hear(video, samples)
      }
    } catch (error) {
      if (!signal.aborted) {
        this.send({ type: "capture-failed", message: String(error) })
      }
    }
  }

  private hear(video: HTMLVideoElement, samples: Float32Array): void {
    const stalled = video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA
    if (video.paused || video.seeking || stalled) return
    if (isCovered(this.heard, video.currentTime)) {
      this.sendChunk(this.chunker.flush())
      return
    }
    const chunk = this.chunker.push(
      samples,
      video.currentTime,
      video.playbackRate
    )
    this.sendChunk(chunk)
    const looping = this.stop?.mode === "loop"
    if (chunk && !chunk.silent && this.pauseAtBreaks && !looping) video.pause()
  }

  private sendChunk(chunk: ReturnType<Chunker["flush"]>): void {
    if (!chunk) return
    if (!chunk.partial) this.heard = mergeRanges([...this.heard, chunk])
    this.send({ type: "audio", chunk })
  }

  private reportTime(): void {
    if (!this.video) return
    this.reportedAt = performance.now()
    this.send({
      type: "time",
      time: this.video.currentTime,
      duration: Number.isFinite(this.video.duration) ? this.video.duration : 0,
      paused: this.video.paused,
      rate: this.video.playbackRate
    })
  }

  private tick(): void {
    if (!this.video?.isConnected) {
      const video = findVideo()
      if (video || this.video) this.attach(video)
      return
    }
    if (this.video.paused) return
    this.enforceStop(this.video)
    if (performance.now() - this.reportedAt >= TIME_REPORT_MS) this.reportTime()
  }

  private enforceStop(video: HTMLVideoElement): void {
    const { stop } = this
    if (!stop) return
    if (stop.mode === "loop" && video.currentTime >= stop.end) {
      video.currentTime = stop.start
      return
    }
    const pastEnd = video.currentTime - stop.end
    const atEnd =
      pastEnd >= -PAUSE_LEAD_SECONDS && pastEnd <= PAUSE_LATE_SECONDS
    if (stop.mode === "pause" && atEnd && !this.pausedForStop) {
      // Remembered so that pressing play carries on into the next line.
      this.pausedForStop = true
      video.pause()
    }
  }

  private receive(message: PanelMessage): void {
    const { video } = this
    if (message.type === "covered") {
      this.heard = message.ranges
      return
    }
    if (message.type === "line-stop") {
      const { stop } = message
      this.stop = stop
      // Lines that arrive while paused at a break have already been heard;
      // pressing play must not pause again at the end of the last one.
      this.pausedForStop =
        stop?.mode === "pause" &&
        video?.paused === true &&
        video.currentTime >= stop.end - PAUSE_LEAD_SECONDS
      return
    }
    if (message.type === "pause-at-breaks") {
      this.pauseAtBreaks = message.on
      return
    }
    if (!video) return
    switch (message.type) {
      case "play": {
        // Rejects when the site blocks playback; the panel keeps showing "paused".
        video.play().catch(() => this.reportTime())
        break
      }
      case "pause": {
        video.pause()
        break
      }
      case "seek": {
        this.pausedForStop = false
        video.currentTime = message.time
        if (message.play) video.play().catch(() => this.reportTime())
        break
      }
      case "rate": {
        video.playbackRate = message.rate
        break
      }
      default: {
        break
      }
    }
  }
}

// The panel injects this file each time it opens; one listener is enough.
const page = globalThis as typeof globalThis & { folionoteListening?: boolean }
if (!page.folionoteListening) {
  page.folionoteListening = true
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name === PANEL_PORT) new PageSession(port).start()
  })
}
