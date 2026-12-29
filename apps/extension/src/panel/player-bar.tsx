import {
  NextIcon,
  PauseIcon,
  PlayIcon,
  PreviousIcon,
  RepeatOne01Icon
} from "@hugeicons-pro/core-stroke-rounded"

import { IconButton } from "./ui"

const SPEEDS = [1, 0.75, 0.5, 1.25]

export function PlayerBar({
  paused,
  rate,
  looping,
  hasLines,
  onToggleLoop,
  onTogglePlay,
  onStep,
  onRate
}: {
  paused: boolean
  rate: number
  looping: boolean
  hasLines: boolean
  onToggleLoop: () => void
  onTogglePlay: () => void
  onStep: (by: 1 | -1) => void
  onRate: (rate: number) => void
}) {
  const nextSpeed = SPEEDS[(SPEEDS.indexOf(rate) + 1) % SPEEDS.length] ?? 1
  return (
    <footer className="flex h-19 shrink-0 items-center justify-between border-t border-separator px-3">
      <IconButton
        aria-pressed={looping}
        className={looping ? "bg-accent-soft text-accent-soft-foreground" : ""}
        disabled={!hasLines}
        icon={RepeatOne01Icon}
        label="单句循环"
        onClick={onToggleLoop}
      />
      <div className="flex items-center gap-2">
        <IconButton
          disabled={!hasLines}
          icon={PreviousIcon}
          label="上一句"
          onClick={() => onStep(-1)}
        />
        <IconButton
          className="w-16 bg-accent text-accent-foreground hover:bg-accent-hover"
          icon={paused ? PlayIcon : PauseIcon}
          label={paused ? "播放" : "暂停"}
          onClick={onTogglePlay}
        />
        <IconButton
          disabled={!hasLines}
          icon={NextIcon}
          label="下一句"
          onClick={() => onStep(1)}
        />
      </div>
      <button
        aria-label={`播放速度 ${rate} 倍`}
        className="h-11 w-14 rounded-lg text-sm font-medium tabular-nums"
        onClick={() => onRate(nextSpeed)}
        type="button"
      >
        {rate}×
      </button>
    </footer>
  )
}
