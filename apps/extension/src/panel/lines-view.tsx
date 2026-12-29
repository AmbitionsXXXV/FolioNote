import type { Word } from "@folionote/japanese"
import { StarIcon } from "@hugeicons-pro/core-stroke-rounded"
import { useEffect, useRef } from "react"

import { formatTime } from "./format"
import { LineText } from "./line-text"
import type { TranscriptLine } from "./transcript"
import { IconButton } from "./ui"
import { useAnalysis } from "./use-analysis"

/** Scrolling by hand means "let me read"; following resumes after this long. */
const FOLLOW_AGAIN_MS = 4000

function LineRow({
  line,
  active,
  hidden,
  saved,
  furigana,
  savedWords,
  selectedWord,
  onPlay,
  onReveal,
  onToggleSaved,
  onSelectWord
}: {
  line: TranscriptLine
  active: boolean
  hidden: boolean
  saved: boolean
  furigana: boolean
  savedWords: ReadonlySet<string>
  selectedWord: Word | null
  onPlay: () => void
  onReveal: () => void
  onToggleSaved: () => void
  onSelectWord: (word: Word) => void
}) {
  const analysis = useAnalysis(line.text)
  const row = useRef<HTMLLIElement>(null)
  const time = formatTime(line.start)

  useEffect(() => {
    const list = row.current?.parentElement
    if (!(active && row.current && list)) return
    const scrolledAt = Number(list.dataset.scrolledAt ?? 0)
    if (Date.now() - scrolledAt < FOLLOW_AGAIN_MS) return
    row.current.scrollIntoView({ block: "center", behavior: "smooth" })
  }, [active])

  const text = (
    <LineText
      analysis={analysis}
      furigana={furigana}
      onSelect={active && !hidden ? onSelectWord : undefined}
      savedWords={savedWords}
      selected={selectedWord}
      text={line.text}
    />
  )
  const textClass = `min-w-0 flex-1 py-2 text-left font-ja text-[17px] ${furigana ? "leading-[34px]" : "leading-7"}`

  return (
    <li
      aria-current={active ? "true" : undefined}
      className={`flex rounded-lg pl-2 ${active ? "bg-accent-soft font-medium" : "text-muted"}`}
      ref={row}
    >
      <button
        aria-label={hidden ? `显示 ${time} 这一句` : `从 ${time} 播放`}
        className={`w-10 shrink-0 self-start py-2 text-left text-xs font-normal text-muted tabular-nums ${furigana ? "leading-[38px]" : "leading-7"}`}
        onClick={hidden ? onReveal : onPlay}
        type="button"
      >
        {time}
      </button>
      {/* The time button does the same for keyboards; the words inside this
          area are buttons themselves, so it can't be one. */}
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
      <div
        className={`${textClass} cursor-pointer ${hidden ? "blur-[6px] select-none" : ""}`}
        aria-hidden={hidden}
        lang="ja"
        onClick={hidden ? onReveal : onPlay}
      >
        {text}
      </div>
      <div className="w-10 shrink-0 pt-1">
        {(active || saved) && !hidden ? (
          <IconButton
            aria-pressed={saved}
            className={`w-10 ${saved ? "text-accent" : "text-muted"}`}
            filled={saved}
            icon={StarIcon}
            label={saved ? "取消存整句" : "存整句"}
            onClick={onToggleSaved}
          />
        ) : null}
      </div>
    </li>
  )
}

const SKELETON_WIDTHS = ["w-60", "w-44"]

export function LinesView({
  lines,
  activeIndex,
  waiting,
  listenFirst,
  revealed,
  furigana,
  savedWords,
  selectedWord,
  isSaved,
  onPlay,
  onReveal,
  onToggleSaved,
  onSelectWord
}: {
  lines: TranscriptLine[]
  activeIndex: number
  /** More lines are being recognized. */
  waiting: boolean
  listenFirst: boolean
  revealed: ReadonlySet<number>
  furigana: boolean
  savedWords: ReadonlySet<string>
  selectedWord: Word | null
  isSaved: (line: TranscriptLine) => boolean
  onPlay: (index: number) => void
  onReveal: (line: TranscriptLine) => void
  onToggleSaved: (line: TranscriptLine) => void
  onSelectWord: (word: Word, line: TranscriptLine) => void
}) {
  const list = useRef<HTMLOListElement>(null)
  const markScrolled = () => {
    if (list.current) list.current.dataset.scrolledAt = String(Date.now())
  }
  return (
    <ol
      aria-label="句子"
      className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-2"
      onTouchMove={markScrolled}
      onWheel={markScrolled}
      ref={list}
    >
      {lines.map((line, index) => (
        <LineRow
          active={index === activeIndex}
          furigana={furigana}
          hidden={
            listenFirst && index >= activeIndex && !revealed.has(line.start)
          }
          key={line.start}
          line={line}
          onPlay={() => onPlay(index)}
          onReveal={() => onReveal(line)}
          onSelectWord={(word) => onSelectWord(word, line)}
          onToggleSaved={() => onToggleSaved(line)}
          saved={isSaved(line)}
          savedWords={savedWords}
          selectedWord={index === activeIndex ? selectedWord : null}
        />
      ))}
      {waiting
        ? SKELETON_WIDTHS.map((width) => (
            <li
              aria-hidden="true"
              className="flex min-h-13 items-center gap-3 px-2"
              key={width}
            >
              <span className="h-2.5 w-7 rounded-sm bg-surface-tertiary" />
              <span className={`h-4 rounded-sm bg-surface-tertiary ${width}`} />
            </li>
          ))
        : null}
    </ol>
  )
}
