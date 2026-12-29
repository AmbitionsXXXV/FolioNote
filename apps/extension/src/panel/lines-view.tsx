import type { Word } from "@folionote/japanese"
import { Fragment, useEffect, useLayoutEffect, useRef } from "react"
import type { CSSProperties, ReactNode, RefObject } from "react"

import { formatTime } from "./format"
import { LineText } from "./line-text"
import type { Speaker } from "./speakers"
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
 * Slides one highlight between lines, stretching it over all that are marked.
 * Layout changes move it at once, unless it is already sliding: then only its
 * destination changes.
 */
function useHighlight(
  content: RefObject<HTMLElement | null>,
  highlight: RefObject<HTMLElement | null>,
  /** Changes whenever other lines are marked. */
  marked: string
): void {
  useLayoutEffect(() => {
    const box = highlight.current
    if (!(box && content.current)) return
    const rows = [
      ...content.current.querySelectorAll<HTMLElement>("[data-marked]")
    ]
    const [first] = rows
    const last = rows.at(-1)
    box.hidden = !first
    if (!(first && last)) return

    let placed = ""
    const place = (animate: boolean) => {
      const top = first.offsetTop
      const height = last.offsetTop + last.offsetHeight - top
      const next = `${top}/${height}`
      if (next === placed) return
      placed = next
      box.toggleAttribute("data-gliding", animate)
      box.style.transform = `translateY(${top}px)`
      box.style.height = `${height}px`
    }
    const wasPlaced = box.style.height !== ""
    place(wasPlaced)
    const observer = new ResizeObserver(() => place(isGliding(box)))
    observer.observe(content.current)
    return () => observer.disconnect()
  }, [content, highlight, marked])
}

/** Keeps the lines where they are when what stands above the list changes. */
function useSteadyScroll(
  scroller: RefObject<HTMLElement | null>,
  picking: boolean
): void {
  const top = useRef<number | null>(null)
  useLayoutEffect(() => {
    const list = scroller.current
    if (!list) return
    const now = list.getBoundingClientRect().top
    if (top.current !== null) list.scrollTop += now - top.current
    top.current = now
  }, [scroller, picking])
}

function LineRow({
  line,
  active,
  marked,
  picking,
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
  /** Under the highlight: the current line, or one that was picked. */
  marked: boolean
  /** Lines are being chosen, so a tap picks instead of playing. */
  picking: boolean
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
    if (!(active && !picking && row.current && list)) return
    const scrolledAt = Number(list.dataset.scrolledAt ?? 0)
    if (Date.now() - scrolledAt < FOLLOW_AGAIN_MS) return
    row.current.scrollIntoView({
      block: "center",
      behavior: reducedMotion.matches ? "auto" : "smooth"
    })
  }, [active, picking])

  const press = hidden ? onReveal : onPlay
  const playLabel = picking ? `选到 ${time} 这一句` : `从 ${time} 播放`
  const text = (
    <LineText
      analysis={analysis}
      furigana={furigana}
      onSelect={active && !hidden && !picking ? onSelectWord : undefined}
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
      data-marked={marked ? "" : undefined}
      data-ready={ready ? "" : undefined}
      ref={row}
      style={{ "--order": arrival } as CSSProperties}
    >
      <button
        aria-label={hidden ? `显示 ${time} 这一句` : playLabel}
        className={`w-10 shrink-0 self-start py-2 text-left text-xs font-normal text-muted tabular-nums ${furigana ? "leading-[38px]" : "leading-7"}`}
        onClick={press}
        type="button"
      >
        {time}
      </button>
      {/* The time button does the same for keyboards; the words inside this
          area are buttons themselves, so it can't be one. */}
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
      <div
        className={`${textClass} line-text cursor-pointer ${marked ? "" : "text-muted"} ${hidden ? "blur-[6px] select-none" : "blur-none"}`}
        aria-hidden={hidden}
        lang="ja"
        onClick={press}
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
        {(active || saved) && !hidden && !picking ? (
          <StarToggle
            isSelected={saved}
            label={saved ? "取消收藏" : "收藏"}
            onChange={onToggleSaved}
          />
        ) : null}
      </div>
    </li>
  )
}

/** Stands above the first line of whoever starts talking. */
function SpeakerRow({
  speaker,
  arrival,
  onPress
}: {
  speaker: Speaker
  arrival: number | undefined
  onPress: (() => void) | undefined
}) {
  return (
    <li
      className={`flex pt-2 pl-10 ${arrival === undefined ? "" : "line-new"}`}
      data-ready=""
      style={{ "--order": arrival } as CSSProperties}
    >
      <button
        className={`h-7 rounded-md px-2 text-[13px] font-semibold enabled:hover:bg-default ${speaker.nameId ? "" : "text-accent"}`}
        disabled={!onPress}
        onClick={onPress}
        type="button"
      >
        {speaker.label}
      </button>
    </li>
  )
}

const SKELETON_WIDTHS = ["w-60", "w-44"]

export function LinesView({
  lines,
  activeIndex,
  picked,
  waiting,
  ending,
  listenFirst,
  revealed,
  furigana,
  translations,
  savedWords,
  selectedWord,
  speakers,
  isSaved,
  onPlay,
  onReveal,
  onToggleSaved,
  onSelectWord,
  onSelectSpeaker
}: {
  lines: TranscriptLine[]
  activeIndex: number
  /** First and last index while lines are being chosen. */
  picked: readonly [number, number] | null
  /** More lines are being recognized. */
  waiting: boolean
  /** Shown after the last line when no more will come. */
  ending: ReactNode
  listenFirst: boolean
  revealed: ReadonlySet<number>
  furigana: boolean
  translations: LineTranslations
  savedWords: ReadonlySet<string>
  selectedWord: Word | null
  /** By the time their line starts. */
  speakers: ReadonlyMap<number, Speaker>
  isSaved: (line: TranscriptLine) => boolean
  onPlay: (index: number) => void
  onReveal: (line: TranscriptLine) => void
  onToggleSaved: (line: TranscriptLine) => void
  onSelectWord: (word: Word, line: TranscriptLine) => void
  onSelectSpeaker: (speaker: Speaker) => void
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLOListElement>(null)
  const highlight = useRef<HTMLDivElement>(null)
  const arrivals = useArrivals(lines)
  const [firstMarked, lastMarked] = picked ?? [activeIndex, activeIndex]
  useHighlight(
    list,
    highlight,
    `${lines[firstMarked]?.start}-${lines[lastMarked]?.start}`
  )
  useSteadyScroll(scroller, picked !== null)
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
          {lines.map((line, index) => {
            const speaker = speakers.get(line.start)
            const previous = speakers.get(lines[index - 1]?.start ?? -1)
            return (
              <Fragment key={line.start}>
                {speaker && speaker.label !== previous?.label ? (
                  <SpeakerRow
                    arrival={arrivals.get(line.start)}
                    onPress={
                      picked ? undefined : () => onSelectSpeaker(speaker)
                    }
                    speaker={speaker}
                  />
                ) : null}
                <LineRow
                  active={index === activeIndex}
                  arrival={arrivals.get(line.start)}
                  furigana={furigana}
                  hidden={
                    listenFirst &&
                    !picked &&
                    index >= activeIndex &&
                    !revealed.has(line.start)
                  }
                  line={line}
                  marked={index >= firstMarked && index <= lastMarked}
                  onPlay={() => onPlay(index)}
                  onReveal={() => onReveal(line)}
                  onSelectWord={(word) => onSelectWord(word, line)}
                  onToggleSaved={() => onToggleSaved(line)}
                  picking={picked !== null}
                  saved={isSaved(line)}
                  savedWords={savedWords}
                  selectedWord={index === activeIndex ? selectedWord : null}
                  translation={translations(line, index === activeIndex)}
                />
              </Fragment>
            )
          })}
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
        {ending}
      </div>
    </div>
  )
}
