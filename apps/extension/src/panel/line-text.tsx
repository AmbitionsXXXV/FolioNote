import type { AnalyzedText, RubySegment, Word } from "@folionote/japanese"

export function Ruby({ segments }: { segments: readonly RubySegment[] }) {
  return segments.map((segment, index) =>
    segment.reading ? (
      <ruby key={`${index}-${segment.text}`}>
        {segment.text}
        <rt>{segment.reading}</rt>
      </ruby>
    ) : (
      segment.text
    )
  )
}

const SAVED_WORD_STYLE =
  "text-accent-soft-foreground underline decoration-accent decoration-2 underline-offset-4"

/** A line as words: saved ones marked, tappable when `onSelect` is given. */
export function LineText({
  text,
  analysis,
  furigana,
  savedWords,
  selected,
  onSelect
}: {
  text: string
  analysis: AnalyzedText | null
  furigana: boolean
  savedWords: ReadonlySet<string>
  selected?: Word | null
  onSelect?: (word: Word) => void
}) {
  if (!analysis) return text
  return analysis.words.map((word) => {
    const body =
      furigana && word.ruby ? <Ruby segments={word.ruby} /> : word.surface
    if (word.isPunctuation) return word.surface
    const isSelected = selected?.index === word.index
    const saved = savedWords.has(word.baseForm) ? SAVED_WORD_STYLE : ""
    if (!onSelect) {
      return (
        <span className={saved} key={word.index}>
          {body}
        </span>
      )
    }
    // Not a <button>: those can't break across lines, so the text would wrap
    // differently each time a line becomes the current one.
    return (
      <span
        className={`cursor-pointer rounded-sm box-decoration-clone ${isSelected ? "bg-accent py-0.5 text-accent-foreground [&_rt]:text-accent-soft-foreground" : `hover:bg-accent-soft ${saved}`}`}
        key={word.index}
        onClick={(event) => {
          event.stopPropagation()
          onSelect(word)
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " ") return
          event.preventDefault()
          onSelect(word)
        }}
        role="button"
        tabIndex={0}
      >
        {body}
      </span>
    )
  })
}
