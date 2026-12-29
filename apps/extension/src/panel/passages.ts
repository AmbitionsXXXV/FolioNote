import type { Word } from "@folionote/japanese"

import type { TimeRange } from "../shared/timeline"
import {
  isSignedOut,
  listPassages,
  removePassage,
  savePassage,
  saveWholePiece
} from "./folionote"
import type { PassageLine, PassageSummary } from "./folionote"
import { getStored, store } from "./storage"
import type { SavedItem, SavedPassage } from "./storage"
import type { TranscriptLine } from "./transcript"
import { analyze } from "./use-analysis"

/** The rest of an uploaded passage is only read in FolioNote. */
const KEPT_LINES = 2

export type SyncProblem = "signed-out" | "failed" | null

const milliseconds = (seconds: number): number => Math.round(seconds * 1000)

function passageWord(word: Word): NonNullable<PassageLine["words"]>[number] {
  const annotated = word.ruby?.some((segment) => segment.reading)
  return {
    text: word.surface,
    ...(word.isPunctuation || word.baseForm === word.surface
      ? {}
      : { baseForm: word.baseForm }),
    ...(annotated && word.ruby ? { ruby: word.ruby } : {})
  }
}

/** The line as it stands now, with its words and furigana. */
async function passageLine(
  line: TranscriptLine,
  translation: string | undefined,
  speaker: string | undefined
): Promise<PassageLine> {
  const analysis = await analyze(line.text)
  const startMs = milliseconds(line.start)
  return {
    startMs,
    endMs: Math.max(startMs, milliseconds(line.end)),
    text: line.text,
    ...(speaker ? { speaker } : {}),
    ...(translation ? { translation } : {}),
    ...(analysis ? { words: analysis.words.map(passageWord) } : {})
  }
}

export interface PassageSource {
  videoUrl: string
  videoTitle: string
}

export async function makePassage(
  source: PassageSource,
  lines: readonly TranscriptLine[],
  translationOf: (line: TranscriptLine) => string | undefined,
  speakerOf: (line: TranscriptLine) => string | undefined,
  /** Given for a whole piece. */
  whole?: { duration: number; heard: readonly TimeRange[] }
): Promise<SavedPassage> {
  const [first] = lines
  if (!first) throw new Error("A passage needs at least one line")
  const content = await Promise.all(
    lines.map((line) => passageLine(line, translationOf(line), speakerOf(line)))
  )
  const severalLines = lines.length === 1 ? "line" : "dialogue"
  return {
    kind: whole ? "whole" : severalLines,
    id: crypto.randomUUID(),
    remoteId: null,
    ...source,
    time: first.start,
    end: Math.max(...lines.map((line) => line.end)),
    lines: content,
    lineCount: lines.length,
    ...(whole
      ? {
          duration: whole.duration,
          covered: whole.heard.reduce(
            (total, range) => total + range.end - range.start,
            0
          )
        }
      : {})
  }
}

const isPassage = (item: SavedItem): item is SavedPassage =>
  item.kind !== "word"

function fromServer(passage: PassageSummary): SavedPassage {
  return {
    kind: passage.kind,
    id: passage.id,
    remoteId: passage.id,
    videoUrl: passage.sourceUrl,
    videoTitle: passage.sourceTitle,
    time: passage.startMs / 1000,
    end: passage.endMs / 1000,
    lines: passage.preview,
    lineCount: passage.lineCount,
    ...(passage.durationMs === null
      ? {}
      : { duration: passage.durationMs / 1000 }),
    ...(passage.coveredMs === null ? {} : { covered: passage.coveredMs / 1000 })
  }
}

function upload(passage: SavedPassage): Promise<string> {
  const source = {
    sourceUrl: passage.videoUrl,
    sourceTitle: passage.videoTitle,
    lines: passage.lines
  }
  return passage.kind === "whole"
    ? saveWholePiece({
        ...source,
        durationMs: milliseconds(passage.duration ?? 0),
        coveredMs: milliseconds(passage.covered ?? 0)
      })
    : savePassage(source)
}

/** Saved here at once; `syncPassages` takes it to FolioNote. */
export const keepPassage = (passage: SavedPassage): Promise<void> =>
  store("saved", (saved) => [
    ...saved.filter(
      (item) =>
        !(
          passage.kind === "whole" &&
          item.kind === "whole" &&
          item.videoUrl === passage.videoUrl
        )
    ),
    passage
  ])

export async function dropPassage(passage: SavedPassage): Promise<void> {
  await store("saved", (saved) => saved.filter(({ id }) => id !== passage.id))
  const { remoteId } = passage
  if (remoteId) await store("removed", (removed) => [...removed, remoteId])
}

async function sendRemovals(): Promise<void> {
  for (const remoteId of getStored("removed")) {
    await removePassage(remoteId)
    await store("removed", (removed) => removed.filter((id) => id !== remoteId))
  }
}

async function sendNew(): Promise<void> {
  const waiting = getStored("saved")
    .filter(isPassage)
    .filter((passage) => passage.remoteId === null)
  for (const passage of waiting) {
    const remoteId = await upload(passage)
    if (getStored("saved").some(({ id }) => id === passage.id)) {
      await store("saved", (saved) =>
        saved.map((item) =>
          item.id === passage.id
            ? {
                ...passage,
                remoteId,
                lines: passage.lines.slice(0, KEPT_LINES)
              }
            : item
        )
      )
    } else {
      // Taken back while it was on its way.
      await store("removed", (removed) => [...removed, remoteId])
      await sendRemovals()
    }
  }
}

/** What another device saved or removed for this video shows up here too. */
async function takeRemote(videoUrl: string): Promise<void> {
  const remote = await listPassages(videoUrl)
  const removed = new Set(getStored("removed"))
  await store("saved", (saved) => [
    ...saved.filter(
      (item) =>
        !isPassage(item) || item.videoUrl !== videoUrl || item.remoteId === null
    ),
    ...remote.filter(({ id }) => !removed.has(id)).map(fromServer)
  ])
}

let running: Promise<SyncProblem> | null = null
let again = false

async function run(videoUrl: string): Promise<SyncProblem> {
  try {
    do {
      again = false
      await sendRemovals()
      await sendNew()
      await takeRemote(videoUrl)
    } while (again)
    return null
  } catch (error) {
    console.error("Syncing favourites failed:", error)
    return isSignedOut(error) ? "signed-out" : "failed"
  } finally {
    running = null
  }
}

/** One pass at a time; a change made during a pass gets another one. */
export function syncPassages(videoUrl: string): Promise<SyncProblem> {
  if (running) again = true
  running ??= run(videoUrl)
  return running
}
