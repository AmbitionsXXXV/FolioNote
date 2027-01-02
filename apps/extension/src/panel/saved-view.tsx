import { Button } from "@heroui/react"
import type { ReactNode } from "react"

import { SIGN_IN_URL } from "./folionote"
import { formatTime } from "./format"
import type { SyncProblem } from "./passages"
import type { SavedItem, SavedPassage, SavedWord } from "./storage"
import { Message, StarToggle } from "./ui"

const REMOVE_LABELS: Record<SavedItem["kind"], string> = {
  word: "取消存词",
  line: "取消存整句",
  dialogue: "取消收藏这段对话",
  whole: "取消收藏整篇"
}

function SavedRow({
  item,
  children,
  onPlay,
  onRemove
}: {
  item: SavedItem
  children: ReactNode
  onPlay: () => void
  onRemove: () => void
}) {
  return (
    <li className="flex items-center rounded-lg hover:bg-default">
      <button
        className="flex min-h-13 min-w-0 flex-1 gap-2 py-2 pl-2 text-left"
        onClick={onPlay}
        type="button"
      >
        <span className="w-8 shrink-0 text-xs leading-6.5 text-muted tabular-nums">
          {formatTime(item.time)}
        </span>
        <span className="min-w-0 text-[17px] leading-6.5">{children}</span>
      </button>
      <StarToggle
        isSelected
        label={REMOVE_LABELS[item.kind]}
        onChange={onRemove}
      />
    </li>
  )
}

function WordText({ word }: { word: SavedWord }) {
  return (
    <>
      <span className="font-ja" lang="ja">
        {word.headword}
      </span>
      {word.reading && word.reading !== word.headword ? (
        <span className="ml-2 text-[13px] text-muted" lang="ja">
          {word.reading}
        </span>
      ) : null}
      {word.meaning ? (
        <span className="block text-sm text-muted">{word.meaning}</span>
      ) : null}
    </>
  )
}

function passageDetail(passage: SavedPassage): string | null {
  if (passage.kind === "line") return null
  // Only the first lines stay here once uploaded; half the names would mislead.
  const isComplete = passage.lines.length === passage.lineCount
  const speakers = isComplete
    ? [...new Set(passage.lines.flatMap((line) => line.speaker ?? []))].join(
        "、"
      )
    : ""
  return [speakers, `${passage.lineCount} 句`].filter(Boolean).join(" · ")
}

function PassageText({ passage }: { passage: SavedPassage }) {
  const detail = passageDetail(passage)
  return (
    <>
      <span className="font-ja" lang="ja">
        {passage.lines[0]?.text}
      </span>
      {detail ? (
        <span className="block text-sm text-muted">{detail}</span>
      ) : null}
    </>
  )
}

const SECTIONS = [
  { kind: "whole", title: "整篇" },
  { kind: "dialogue", title: "对话" },
  { kind: "line", title: "句子" },
  { kind: "word", title: "词" }
] as const

export function SavedView({
  items,
  problem,
  onRetry,
  onPlay,
  onRemove
}: {
  items: SavedItem[]
  /** Why what is listed here isn't in FolioNote. */
  problem: SyncProblem
  onRetry: () => void
  onPlay: (item: SavedItem) => void
  onRemove: (item: SavedItem) => void
}) {
  if (items.length === 0) return <Message text="这一集还没存过" />
  const byTime = items.toSorted((a, b) => a.time - b.time)
  const unsent = items.some(
    (item) => item.kind !== "word" && item.remoteId === null
  )
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      {problem && unsent ? (
        <div className="flex items-center gap-3 px-4 pt-3" role="status">
          <p className="flex-1 text-sm">还没同步到 FolioNote</p>
          <Button
            onPress={() => {
              if (problem === "signed-out") {
                void chrome.tabs.create({ url: SIGN_IN_URL })
              } else onRetry()
            }}
            size="sm"
            variant="tertiary"
          >
            {problem === "signed-out" ? "登录" : "重试"}
          </Button>
        </div>
      ) : null}
      {SECTIONS.map(({ kind, title }) => {
        const shown = byTime.filter((item) => item.kind === kind)
        if (shown.length === 0) return null
        return (
          <section key={kind}>
            <h2 className="px-4 pt-3 text-sm font-medium text-muted">
              {title}
            </h2>
            <ul className="px-2 py-1">
              {shown.map((item) => (
                <SavedRow
                  item={item}
                  key={item.id}
                  onPlay={() => onPlay(item)}
                  onRemove={() => onRemove(item)}
                >
                  {item.kind === "word" ? (
                    <WordText word={item} />
                  ) : (
                    <PassageText passage={item} />
                  )}
                </SavedRow>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
