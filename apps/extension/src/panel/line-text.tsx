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
    return (
      <button
        className={`rounded-sm ${isSelected ? "bg-accent text-accent-foreground" : `hover:bg-accent-soft ${saved}`}`}
        key={word.index}
        onClick={(event) => {
          event.stopPropagation()
          onSelect(word)
        }}
        type="button"
      >
        {body}
      </button>
    )
  })
}
