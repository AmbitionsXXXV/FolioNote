import type { Word } from "@folionote/japanese"
import { useEffect, useLayoutEffect, useRef } from "react"
import type { CSSProperties, ReactNode, RefObject } from "react"

import { formatTime } from "./format"
import { LineText } from "./line-text"
import type { TranscriptLine } from "./transcript"
import { StarToggle } from "./ui"
import { useAnalysis } from "./use-analysis"
import type { LineTranslations } from "./use-translations"

/** Scrolling by hand means "let me read"; following resumes after this long. */
const FOLLOW_AGAIN_MS = 4000

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)")

/**
 * Lines recognized while the panel is open, with their place in their batch.
 * Lines that were there already, or that only got corrected, don't move.
 */
function useArrivals(
  lines: readonly TranscriptLine[]
): ReadonlyMap<number, number> {
  const known = useRef<ReadonlySet<number>>(
    new Set(lines.map((line) => line.start))
  )
  const lastEnd = useRef(lines.at(-1)?.end ?? 0)
  const arrivals = useRef(new Map<number, number>())
  let order = 0
  for (const line of lines) {
    if (known.current.has(line.start) || arrivals.current.has(line.start)) {
      continue
    }
    if (line.start >= lastEnd.current) {
      arrivals.current.set(line.start, order)
      order += 1
    }
  }
  useEffect(() => {
    known.current = new Set(lines.map((line) => line.start))
    lastEnd.current = lines.at(-1)?.end ?? 0
  }, [lines])
  return arrivals.current
}

/** Still on its way to the current line. */
const isGliding = (box: HTMLElement): boolean =>
  box
    .getAnimations()
    .some(
      (animation) =>
        animation instanceof CSSTransition &&
        animation.transitionProperty !== "opacity"
    )

/**
 * Slides one highlight between lines. Layout changes move it at once, unless it
 * is already sliding: then only its destination changes.
 */
function useHighlight(
  content: RefObject<HTMLElement | null>,
  highlight: RefObject<HTMLElement | null>,
  activeStart: number | undefined
): void {
  useLayoutEffect(() => {
    const box = highlight.current
    const row = content.current?.querySelector<HTMLElement>("[aria-current]")
    if (!(box && content.current)) return
    box.hidden = !row
    if (!row) return

    let placed = ""
    const place = (animate: boolean) => {
      const next = `${row.offsetTop}/${row.offsetHeight}`
      if (next === placed) return
      placed = next
      box.toggleAttribute("data-gliding", animate)
      box.style.transform = `translateY(${row.offsetTop}px)`
      box.style.height = `${row.offsetHeight}px`
    }
    const wasPlaced = box.style.height !== ""
    place(wasPlaced)
    const observer = new ResizeObserver(() => place(isGliding(box)))
    observer.observe(content.current)
    return () => observer.disconnect()
  }, [content, highlight, activeStart])
}

function LineRow({
  line,
  active,
  arrival,
  hidden,
  saved,
  furigana,
  savedWords,
  selectedWord,
  translation,
  onPlay,
  onReveal,
  onToggleSaved,
  onSelectWord
}: {
  line: TranscriptLine
  active: boolean
  /** Place in the batch it came in with; undefined for lines already shown. */
  arrival: number | undefined
  hidden: boolean
  saved: boolean
  furigana: boolean
  savedWords: ReadonlySet<string>
  selectedWord: Word | null
  translation: ReactNode
  onPlay: () => void
  onReveal: () => void
  onToggleSaved: () => void
  onSelectWord: (word: Word) => void
}) {
  const { analysis, ready } = useAnalysis(line.text)
  const row = useRef<HTMLLIElement>(null)
  const time = formatTime(line.start)

  useEffect(() => {
    const list = row.current?.closest<HTMLElement>("[data-scroller]")
    if (!(active && row.current && list)) return
    const scrolledAt = Number(list.dataset.scrolledAt ?? 0)
    if (Date.now() - scrolledAt < FOLLOW_AGAIN_MS) return
    row.current.scrollIntoView({
      block: "center",
      behavior: reducedMotion.matches ? "auto" : "smooth"
    })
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
      className={`flex rounded-lg pl-2 ${arrival === undefined ? "" : "line-new"}`}
      data-ready={ready ? "" : undefined}
      ref={row}
      style={{ "--order": arrival } as CSSProperties}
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
        className={`${textClass} line-text cursor-pointer ${active ? "" : "text-muted"} ${hidden ? "blur-[6px] select-none" : "blur-none"}`}
        aria-hidden={hidden}
        lang="ja"
        onClick={hidden ? onReveal : onPlay}
      >
        {text}
        {translation ? (
          <div
            className="font-sans text-sm leading-[22px] text-muted"
            lang="zh"
          >
            {translation}
          </div>
        ) : null}
      </div>
      <div className="w-10 shrink-0 pt-1">
        {(active || saved) && !hidden ? (
          <StarToggle
            isSelected={saved}
            label={saved ? "取消存整句" : "存整句"}
            onChange={onToggleSaved}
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
  stopped,
  listenFirst,
  revealed,
  furigana,
  translations,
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
  /** Shown after the last line when no more will come. */
  stopped: ReactNode
  listenFirst: boolean
  revealed: ReadonlySet<number>
  furigana: boolean
  translations: LineTranslations
  savedWords: ReadonlySet<string>
  selectedWord: Word | null
  isSaved: (line: TranscriptLine) => boolean
  onPlay: (index: number) => void
  onReveal: (line: TranscriptLine) => void
  onToggleSaved: (line: TranscriptLine) => void
  onSelectWord: (word: Word, line: TranscriptLine) => void
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLOListElement>(null)
  const highlight = useRef<HTMLDivElement>(null)
  const arrivals = useArrivals(lines)
  useHighlight(list, highlight, lines[activeIndex]?.start)
  const markScrolled = () => {
    if (scroller.current) {
      scroller.current.dataset.scrolledAt = String(Date.now())
    }
  }
  return (
    <div
      className="min-h-0 flex-1 overflow-y-auto p-2"
      data-scroller
      onTouchMove={markScrolled}
      onWheel={markScrolled}
      ref={scroller}
    >
      <div className="relative">
        <div
          className="line-highlight absolute inset-x-0 top-0 rounded-lg bg-accent-soft"
          hidden
          ref={highlight}
        />
        <ol
          aria-label="句子"
          className="relative flex flex-col gap-0.5"
          ref={list}
        >
          {lines.map((line, index) => (
            <LineRow
              active={index === activeIndex}
              arrival={arrivals.get(line.start)}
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
              translation={translations(line, index === activeIndex)}
            />
          ))}
          {waiting
            ? SKELETON_WIDTHS.map((width) => (
                <li
                  aria-hidden="true"
                  className="flex min-h-13 items-center gap-3 px-2 motion-safe:animate-pulse"
                  key={width}
                >
                  <span className="h-2.5 w-7 rounded-sm bg-surface-tertiary" />
                  <span
                    className={`h-4 rounded-sm bg-surface-tertiary ${width}`}
                  />
                </li>
              ))
            : null}
        </ol>
        {stopped}
      </div>
    </div>
  )
}
