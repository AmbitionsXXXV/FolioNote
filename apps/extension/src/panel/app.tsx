import type { Word } from "@folionote/japanese"
import { Button, Tabs } from "@heroui/react"
import { Search01Icon } from "@hugeicons-pro/core-stroke-rounded"
import { useEffect, useMemo, useState, useSyncExternalStore } from "react"

import { DisplayMenu } from "./display-menu"
import { removeWord } from "./folionote"
import { LinesView } from "./lines-view"
import { nameCorrector } from "./names"
import { NamesView } from "./names-view"
import { PlayerBar } from "./player-bar"
import { SavedView } from "./saved-view"
import { SearchView } from "./search-view"
import type { Session } from "./session"
import { addSaved, dropSaved, findSavedLine, useStored } from "./storage"
import type { SavedItem, SavedWord } from "./storage"
import { activeLineIndex } from "./transcript"
import type { TranscriptLine } from "./transcript"
import { IconButton, Message } from "./ui"
import { WordSheet } from "./word-sheet"

const TABS = [
  { id: "lines", label: "句子" },
  { id: "saved", label: "已存" }
] as const
type Tab = (typeof TABS)[number]["id"]

const PANEL = "flex min-h-0 flex-1 flex-col border-t border-separator p-0"

const NO_LINES: ReadonlySet<number> = new Set()

export function App({ session }: { session: Session }) {
  const state = useSyncExternalStore(session.subscribe, session.getState)
  const names = useStored("names")
  const saved = useStored("saved")
  const settings = useStored("settings")
  const [view, setView] = useState<"main" | "search" | "names">("main")
  const [tab, setTab] = useState<Tab>("lines")
  const [loopStart, setLoopStart] = useState<number | null>(null)
  const [revealed, setRevealed] = useState(NO_LINES)
  const [selection, setSelection] = useState<{
    word: Word
    line: TranscriptLine
  } | null>(null)

  const lines = useMemo(() => {
    const correct = nameCorrector(names)
    return state.lines.map((line) => ({ ...line, text: correct(line.text) }))
  }, [names, state.lines])

  // While looping, playback can touch the next line before it jumps back, so
  // the looped line stays current until the reader moves on.
  const loopIndex = lines.findIndex((line) => line.start === loopStart)
  const activeIndex =
    loopIndex === -1 ? activeLineIndex(lines, state.time) : loopIndex
  const active = lines[activeIndex]
  const looping = loopIndex !== -1

  const stopMode = (looping && "loop") || (settings.pauseEachLine && "pause")
  const { start, end } = active ?? {}
  useEffect(() => {
    session.setLineStop(
      stopMode && start !== undefined && end !== undefined
        ? { mode: stopMode, start, end }
        : null
    )
  }, [session, stopMode, start, end, state.hasVideo])

  useEffect(() => {
    session.send({ type: "pause-at-breaks", on: settings.pauseEachLine })
  }, [session, settings.pauseEachLine, state.hasVideo])

  // Lines hide again once playback has moved on, so a second listen counts.
  useEffect(() => setRevealed(NO_LINES), [start])

  const savedHere = saved.filter((item) => item.videoUrl === state.videoUrl)
  const savedWords = useMemo(
    () =>
      new Map(
        saved
          .filter((item): item is SavedWord => item.kind === "word")
          .map((item) => [item.baseForm, item])
      ),
    [saved]
  )
  const savedBaseForms = useMemo(() => new Set(savedWords.keys()), [savedWords])

  const playLine = (index: number) => {
    const line = lines[index]
    if (!line) return
    setSelection(null)
    if (looping) setLoopStart(line.start)
    session.seek(line.start)
  }

  const playAt = (time: number) => {
    setView("main")
    setTab("lines")
    setLoopStart(null)
    session.seek(time)
  }

  const toggleLine = async (line: TranscriptLine) => {
    const existing = findSavedLine(saved, state.videoUrl, line.start)
    if (existing) {
      await dropSaved(existing.id)
      return
    }
    await addSaved({
      kind: "line",
      id: crypto.randomUUID(),
      videoUrl: state.videoUrl,
      videoTitle: state.title,
      time: line.start,
      text: line.text
    })
  }

  const removeSaved = async (item: SavedItem) => {
    if (item.kind === "word" && item.entryId !== null) {
      try {
        await removeWord(item.entryId)
      } catch (error) {
        // Keep it listed: it is still in the notebook.
        console.error("Removing the word failed:", error)
        return
      }
    }
    await dropSaved(item.id)
  }

  const player = (
    <PlayerBar
      hasLines={lines.length > 0}
      looping={looping}
      onRate={(rate) => session.send({ type: "rate", rate })}
      onStep={(by) => playLine(Math.max(0, activeIndex + by))}
      onToggleLoop={() => setLoopStart(looping ? null : (start ?? null))}
      onTogglePlay={() => {
        setSelection(null)
        session.send({ type: state.paused ? "play" : "pause" })
      }}
      paused={state.paused}
      rate={state.rate}
    />
  )

  if (view === "names") return <NamesView onClose={() => setView("main")} />
  if (view === "search") {
    return (
      <>
        <SearchView
          lines={lines}
          onClose={() => setView("main")}
          onPlay={(line) => playAt(line.start)}
        />
        {player}
      </>
    )
  }

  const header = (
    <header className="flex h-15 shrink-0 items-center pr-2 pl-4">
      <h1 className="min-w-0 flex-1 truncate font-semibold" lang="ja">
        {state.title}
      </h1>
      <IconButton
        icon={Search01Icon}
        label="搜索台词"
        onPress={() => setView("search")}
      />
      <DisplayMenu onOpenNames={() => setView("names")} />
    </header>
  )

  if (!state.hasVideo) {
    return <Message text="这个页面没有视频" />
  }
  if (state.recognizer === "off" && lines.length === 0) {
    return (
      <>
        {header}
        <Message text="Mac 上的识别程序没有运行">
          <Button onPress={() => session.retryRecognizer()} size="lg">
            重试
          </Button>
        </Message>
      </>
    )
  }

  const selectedSaved = selection
    ? savedWords.get(selection.word.baseForm)
    : undefined
  const waiting =
    state.recognizer !== "off" &&
    !state.captureFailed &&
    (state.recognizing || lines.length === 0)

  return (
    <>
      {header}
      <Tabs
        className="min-h-0 flex-1 gap-0"
        onSelectionChange={(key) => {
          setSelection(null)
          setTab(key as Tab)
        }}
        selectedKey={tab}
      >
        <Tabs.ListContainer className="mx-4 mb-2 shrink-0 bg-default">
          <Tabs.List aria-label="内容">
            {TABS.map(({ id, label }) => (
              <Tabs.Tab id={id} key={id}>
                {label}
                <Tabs.Indicator />
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </Tabs.ListContainer>
        <Tabs.Panel className={PANEL} id="lines">
          {state.captureFailed && lines.length === 0 ? (
            <Message text="读不到这个视频的声音" />
          ) : (
            <LinesView
              activeIndex={activeIndex}
              furigana={settings.furigana}
              isSaved={(line) =>
                findSavedLine(savedHere, state.videoUrl, line.start) !==
                undefined
              }
              lines={lines}
              listenFirst={settings.listenFirst}
              onPlay={playLine}
              onReveal={(line) =>
                setRevealed((current) => new Set([...current, line.start]))
              }
              onSelectWord={(word, line) => {
                session.send({ type: "pause" })
                setSelection({ word, line })
              }}
              onToggleSaved={toggleLine}
              revealed={revealed}
              savedWords={savedBaseForms}
              selectedWord={selection?.word ?? null}
              waiting={waiting}
            />
          )}
        </Tabs.Panel>
        <Tabs.Panel className={PANEL} id="saved">
          <SavedView
            items={savedHere}
            onPlay={(item) => playAt(item.time)}
            onRemove={removeSaved}
          />
        </Tabs.Panel>
      </Tabs>
      {selection ? (
        <WordSheet
          key={`${selection.line.start}-${selection.word.index}`}
          line={selection.line}
          lineSaved={
            findSavedLine(savedHere, state.videoUrl, selection.line.start) !==
            undefined
          }
          onClose={() => setSelection(null)}
          onToggleLine={() => toggleLine(selection.line)}
          savedWord={selectedSaved}
          videoTitle={state.title}
          videoUrl={state.videoUrl}
          word={selection.word}
        />
      ) : (
        player
      )}
    </>
  )
}
