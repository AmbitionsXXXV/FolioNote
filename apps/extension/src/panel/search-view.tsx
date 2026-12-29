import { Cancel01Icon } from "@hugeicons-pro/core-stroke-rounded"
import { useState } from "react"

import { formatTime } from "./format"
import type { TranscriptLine } from "./transcript"
import { IconButton, Message, PageHeader } from "./ui"

function Highlighted({ text, query }: { text: string; query: string }) {
  const at = text.toLowerCase().indexOf(query.toLowerCase())
  return (
    <>
      {text.slice(0, at)}
      <mark className="rounded-sm bg-accent-soft px-0.5 text-accent-soft-foreground">
        {text.slice(at, at + query.length)}
      </mark>
      {text.slice(at + query.length)}
    </>
  )
}

export function SearchView({
  lines,
  onPlay,
  onClose
}: {
  lines: TranscriptLine[]
  onPlay: (line: TranscriptLine) => void
  onClose: () => void
}) {
  const [input, setInput] = useState("")
  const query = input.trim()
  const found = query
    ? lines.filter((line) =>
        line.text.toLowerCase().includes(query.toLowerCase())
      )
    : []
  return (
    <>
      <PageHeader>
        <input
          aria-label="搜索台词"
          // The reader just pressed search; typing is the only next step.
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus
          className="ml-2 h-11 min-w-0 flex-1 rounded-lg border border-field-border bg-background px-3"
          lang="ja"
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            // Esc also dismisses an input method's candidates.
            if (event.key === "Escape" && !event.nativeEvent.isComposing) {
              onClose()
            }
          }}
          value={input}
        />
        <IconButton icon={Cancel01Icon} label="关闭搜索" onClick={onClose} />
      </PageHeader>
      <ul className="min-h-0 flex-1 overflow-y-auto p-2">
        {found.map((line) => (
          <li key={line.start}>
            <button
              className="flex w-full gap-2 rounded-lg p-2 text-left hover:bg-default"
              onClick={() => onPlay(line)}
              type="button"
            >
              <span className="w-8 shrink-0 text-xs leading-7 text-muted tabular-nums">
                {formatTime(line.start)}
              </span>
              <span className="font-ja text-[17px] leading-7" lang="ja">
                <Highlighted query={query} text={line.text} />
              </span>
            </button>
          </li>
        ))}
      </ul>
      {query && found.length === 0 ? <Message text="没有找到" /> : null}
    </>
  )
}
