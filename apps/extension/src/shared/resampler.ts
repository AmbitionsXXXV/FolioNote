export const SPEECH_SAMPLE_RATE = 16_000
/** Below Nyquist (8 kHz) so the filter's slope ends before aliasing starts. */
const CUTOFF_HZ = 7200
/** Filter half-width in output samples; 12 keeps speech clean at low cost. */
const HALF_WIDTH_OUTPUT_SAMPLES = 12

/** Streaming windowed-sinc converter from the page's rate to Whisper's 16 kHz. */
export class Resampler {
  private readonly step: number
  private readonly halfWidth: number
  private readonly cutoff: number
  private pending = new Float32Array(0)
  /** Position of the next output sample, in input samples of `pending`. */
  private position: number

  constructor(inputRate: number) {
    this.step = inputRate / SPEECH_SAMPLE_RATE
    this.halfWidth = Math.ceil(
      HALF_WIDTH_OUTPUT_SAMPLES * Math.max(1, this.step)
    )
    this.cutoff = Math.min(CUTOFF_HZ / inputRate, 0.5)
    this.pending = new Float32Array(this.halfWidth)
    this.position = this.halfWidth
  }

  push(input: Float32Array): Float32Array {
    const samples = new Float32Array(this.pending.length + input.length)
    samples.set(this.pending)
    samples.set(input, this.pending.length)

    const output: number[] = []
    while (this.position + this.halfWidth < samples.length) {
      output.push(this.sampleAt(samples, this.position))
      this.position += this.step
    }
    const keepFrom = Math.max(0, Math.floor(this.position) - this.halfWidth)
    this.pending = samples.slice(keepFrom)
    this.position -= keepFrom
    return Float32Array.from(output)
  }

  private sampleAt(samples: Float32Array, position: number): number {
    const from = Math.max(0, Math.ceil(position - this.halfWidth))
    const to = Math.min(
      samples.length - 1,
      Math.floor(position + this.halfWidth)
    )
    let sum = 0
    let weight = 0
    for (let index = from; index <= to; index++) {
      const offset = index - position
      const phase = 2 * Math.PI * this.cutoff * offset
      const sinc = offset === 0 ? 1 : Math.sin(phase) / phase
      const window = 0.5 + 0.5 * Math.cos((Math.PI * offset) / this.halfWidth)
      sum += (samples[index] ?? 0) * sinc * window
      weight += sinc * window
    }
    return sum / weight
  }
}
