import { Button } from "@heroui/react"
import { ArrowLeft01Icon, PlayIcon } from "@hugeicons-pro/core-stroke-rounded"

import type { TimeRange } from "../shared/timeline"
import { formatLength, formatTime } from "./format"
import { Icon, IconButton, PageHeader } from "./ui"

/** What is still missing before the whole piece can be kept complete. */
export function WholeView({
  missing,
  saving,
  onPlay,
  onSave,
  onClose
}: {
  missing: readonly TimeRange[]
  saving: boolean
  onPlay: (time: number) => void
  onSave: () => void
  onClose: () => void
}) {
  return (
    <>
      <PageHeader>
        <IconButton icon={ArrowLeft01Icon} label="返回" onPress={onClose} />
        <h1 className="flex-1 font-semibold">收藏整篇</h1>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <h2 className="px-4 pt-5 pb-1 text-sm text-muted">
          还有 {missing.length} 段没听写
        </h2>
        <ul>
          {missing.map((range) => (
            <li className="border-b border-separator" key={range.start}>
              <button
                className="flex min-h-14 w-full items-center gap-3 px-4 text-left hover:bg-default"
                onClick={() => onPlay(range.start)}
                type="button"
              >
                <span className="flex-1 tabular-nums">
                  {formatTime(range.start)}–{formatTime(range.end)}
                </span>
                <span className="text-sm text-muted">
                  {formatLength(range.end - range.start)}
                </span>
                <Icon icon={PlayIcon} size={16} />
              </button>
            </li>
          ))}
        </ul>
      </div>
      <footer className="shrink-0 border-t border-separator p-4">
        <Button fullWidth isDisabled={saving} onPress={onSave} size="lg">
          收藏已听写的部分
        </Button>
      </footer>
    </>
  )
}
