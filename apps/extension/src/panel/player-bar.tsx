import { Button, ToggleButton } from "@heroui/react"
import {
  NextIcon,
  PauseIcon,
  PlayIcon,
  PreviousIcon,
  RepeatOne01Icon
} from "@hugeicons-pro/core-stroke-rounded"

import { Icon, IconButton } from "./ui"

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
      <ToggleButton
        aria-label="单句循环"
        isDisabled={!hasLines}
        isIconOnly
        isSelected={looping}
        onChange={onToggleLoop}
        size="lg"
        variant="ghost"
      >
        <Icon icon={RepeatOne01Icon} />
      </ToggleButton>
      <div className="flex items-center gap-2">
        <IconButton
          isDisabled={!hasLines}
          icon={PreviousIcon}
          label="上一句"
          onPress={() => onStep(-1)}
        />
        <IconButton
          className="w-16"
          icon={paused ? PlayIcon : PauseIcon}
          label={paused ? "播放" : "暂停"}
          onPress={onTogglePlay}
          variant="primary"
        />
        <IconButton
          isDisabled={!hasLines}
          icon={NextIcon}
          label="下一句"
          onPress={() => onStep(1)}
        />
      </div>
      <Button
        aria-label={`播放速度 ${rate} 倍`}
        className="w-14 px-0 text-sm tabular-nums"
        onPress={() => onRate(nextSpeed)}
        size="lg"
        variant="ghost"
      >
        {rate}×
      </Button>
    </footer>
  )
}
