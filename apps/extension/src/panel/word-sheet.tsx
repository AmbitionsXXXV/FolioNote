import type { Word } from "@folionote/japanese"
import { Button } from "@heroui/react"
import { Cancel01Icon } from "@hugeicons-pro/core-stroke-rounded"
import { useEffect, useState } from "react"

import {
  isSignedOut,
  lookUpMeaning,
  removeWord,
  saveWord,
  SIGN_IN_URL
} from "./folionote"
import { addSaved, dropSaved } from "./storage"
import type { SavedWord } from "./storage"
import type { TranscriptLine } from "./transcript"
import { IconButton } from "./ui"

const POS_LABELS: Record<Word["pos"], string> = {
  noun: "名词",
  pronoun: "代词",
  verb: "动词",
  adjective: "形容词",
  adverb: "副词",
  particle: "助词",
  auxiliary: "助动词",
  expression: "表达"
}

type Problem = "signed-out" | "failed" | null

export function WordSheet({
  word,
  line,
  videoUrl,
  videoTitle,
  savedWord,
  lineSaved,
  onToggleLine,
  onClose
}: {
  word: Word
  line: TranscriptLine
  videoUrl: string
  videoTitle: string
  savedWord: SavedWord | undefined
  lineSaved: boolean
  onToggleLine: () => void
  onClose: () => void
}) {
  const [meaning, setMeaning] = useState<string | null>(null)
  const [problem, setProblem] = useState<Problem>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let current = true
    const load = async () => {
      try {
        const found = await lookUpMeaning(word.baseForm, word.reading)
        if (current) setMeaning(found)
      } catch (error) {
        console.error("Word lookup failed:", error)
        if (current && isSignedOut(error)) setProblem("signed-out")
      }
    }
    void load()
    return () => {
      current = false
    }
  }, [word.baseForm, word.reading])

  const toggleWord = async () => {
    setBusy(true)
    setProblem(null)
    try {
      if (savedWord) {
        if (savedWord.entryId !== null) await removeWord(savedWord.entryId)
        await dropSaved(savedWord.id)
      } else {
        const entryId = await saveWord({
          headword: word.surface,
          reading: word.reading,
          baseForm: word.baseForm,
          pos: POS_LABELS[word.pos],
          sentence: line.text
        })
        await addSaved({
          kind: "word",
          id: crypto.randomUUID(),
          videoUrl,
          videoTitle,
          time: line.start,
          headword: word.surface,
          reading: word.reading,
          baseForm: word.baseForm,
          meaning,
          entryId
        })
      }
    } catch (error) {
      console.error("Saving the word failed:", error)
      setProblem(isSignedOut(error) ? "signed-out" : "failed")
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      aria-label={word.surface}
      className="flex shrink-0 flex-col gap-4 border-t border-border bg-background p-4 shadow-overlay"
    >
      <div className="flex items-start">
        <div className="flex-1">
          <p className="min-h-5 text-sm text-muted" lang="ja">
            {word.reading}
          </p>
          <h2 className="font-ja mt-1 text-3xl font-semibold" lang="ja">
            {word.surface}
          </h2>
          <p className="mt-1 min-h-6">
            {meaning ? <span className="mr-2 text-base">{meaning}</span> : null}
            <span className="text-sm text-muted">{POS_LABELS[word.pos]}</span>
          </p>
        </div>
        <IconButton icon={Cancel01Icon} label="关闭" onPress={onClose} />
      </div>
      <p
        className="font-ja rounded-lg bg-surface-secondary p-3 leading-6.5"
        lang="ja"
      >
        {line.text}
      </p>
      {problem === "failed" ? <p role="alert">没存上，请再试一次</p> : null}
      <div className="flex gap-2">
        {problem === "signed-out" ? (
          <Button
            className="flex-1"
            onPress={() => chrome.tabs.create({ url: SIGN_IN_URL })}
            size="lg"
          >
            登录 FolioNote
          </Button>
        ) : (
          <Button
            aria-pressed={savedWord !== undefined}
            className="flex-1"
            isDisabled={busy}
            onPress={toggleWord}
            size="lg"
            variant={savedWord ? "tertiary" : "primary"}
          >
            {savedWord ? "已存这个词" : "存这个词"}
          </Button>
        )}
        <Button
          aria-pressed={lineSaved}
          className="flex-1"
          onPress={onToggleLine}
          size="lg"
          variant="tertiary"
        >
          {lineSaved ? "已存整句" : "存整句"}
        </Button>
      </div>
    </section>
  )
}
