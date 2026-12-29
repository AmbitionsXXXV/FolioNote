import { StarIcon } from "@hugeicons-pro/core-stroke-rounded"
import type { ReactNode } from "react"

import { formatTime } from "./format"
import type { SavedItem, SavedLine, SavedWord } from "./storage"
import { IconButton, Message } from "./ui"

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
      <IconButton
        aria-pressed
        className="w-10 text-accent"
        filled
        icon={StarIcon}
        label={item.kind === "word" ? "取消存词" : "取消存整句"}
        onClick={onRemove}
      />
    </li>
  )
}

function SavedSection({
  title,
  children
}: {
  title: string
  children: ReactNode
}) {
  return (
    <section>
      <h2 className="px-4 pt-3 text-sm font-medium text-muted">{title}</h2>
      <ul className="px-2 py-1">{children}</ul>
    </section>
  )
}

export function SavedView({
  items,
  onPlay,
  onRemove
}: {
  items: SavedItem[]
  onPlay: (item: SavedItem) => void
  onRemove: (item: SavedItem) => void
}) {
  if (items.length === 0) return <Message text="这一集还没存过" />
  const byTime = [...items].sort((a, b) => a.time - b.time)
  const words = byTime.filter((item): item is SavedWord => item.kind === "word")
  const lines = byTime.filter((item): item is SavedLine => item.kind === "line")
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      {words.length > 0 ? (
        <SavedSection title="词">
          {words.map((word) => (
            <SavedRow
              item={word}
              key={word.id}
              onPlay={() => onPlay(word)}
              onRemove={() => onRemove(word)}
            >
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
            </SavedRow>
          ))}
        </SavedSection>
      ) : null}
      {lines.length > 0 ? (
        <SavedSection title="句子">
          {lines.map((line) => (
            <SavedRow
              item={line}
              key={line.id}
              onPlay={() => onPlay(line)}
              onRemove={() => onRemove(line)}
            >
              <span className="font-ja" lang="ja">
                {line.text}
              </span>
            </SavedRow>
          ))}
        </SavedSection>
      ) : null}
    </div>
  )
}
