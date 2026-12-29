import { useSyncExternalStore } from "react"

import type { PassageLine } from "./folionote"
import { DEFAULT_NAMES } from "./names"
import type { NameRule } from "./names"
import {
  DEFAULT_LOCAL,
  DEFAULT_TRANSCRIBE,
  DEFAULT_TRANSLATE
} from "./services"
import type { LocalTranslation, ServiceKeys, TaskSettings } from "./services"
import type { KnownVoices } from "./speakers"

interface SavedBase {
  id: string
  videoUrl: string
  videoTitle: string
  /** Seconds into the video. */
  time: number
}

export interface SavedWord extends SavedBase {
  kind: "word"
  headword: string
  reading: string | null
  baseForm: string
  meaning: string | null
  /** The notebook entry this save created; null when it was there already. */
  entryId: number | null
}

/** A line, several in a row, or everything heard of the video. */
export interface SavedPassage extends SavedBase {
  kind: "line" | "dialogue" | "whole"
  /** Its id in FolioNote; null until it has got there. */
  remoteId: string | null
  end: number
  /** All lines until it is in FolioNote, then only the first ones. */
  lines: PassageLine[]
  lineCount: number
  /** Whole pieces only: seconds of video, and how much of it was heard. */
  duration?: number
  covered?: number
}

export type SavedItem = SavedWord | SavedPassage

/** How the first version kept a line. */
interface FirstVersionLine extends SavedBase {
  kind: "line"
  text: string
}

export const upgradeSaved = (
  items: readonly (SavedItem | FirstVersionLine)[]
): SavedItem[] =>
  items.map((item) => {
    if (!("text" in item)) return item
    const { text, ...base } = item
    const startMs = Math.round(base.time * 1000)
    return {
      ...base,
      remoteId: null,
      end: base.time,
      lines: [{ startMs, endMs: startMs, text }],
      lineCount: 1
    }
  })

export interface Settings {
  furigana: boolean
  translation: boolean
  listenFirst: boolean
  pauseEachLine: boolean
  /** Say who is speaking. Off until checked against lines labelled by ear. */
  speakers: boolean
}

interface StoredValues {
  names: NameRule[]
  /** Kept on this Mac only, like the keys. */
  voices: KnownVoices
  saved: SavedItem[]
  /** FolioNote ids of passages dropped here but not there yet. */
  removed: string[]
  settings: Settings
  transcribe: TaskSettings
  translate: TaskSettings
  /** Kept on this Mac only; they go nowhere but to their own service. */
  keys: ServiceKeys
  local: LocalTranslation
}

const INITIAL: StoredValues = {
  names: DEFAULT_NAMES,
  voices: {},
  saved: [],
  removed: [],
  settings: {
    furigana: true,
    translation: false,
    listenFirst: false,
    pauseEachLine: false,
    speakers: false
  },
  transcribe: DEFAULT_TRANSCRIBE,
  translate: DEFAULT_TRANSLATE,
  keys: { gemini: "", openai: "" },
  local: DEFAULT_LOCAL
}

let values = INITIAL
const listeners = new Set<() => void>()

/** Values from an earlier version, completed with what came later. */
const upToDate = (stored: Partial<StoredValues>): StoredValues => ({
  ...INITIAL,
  ...stored,
  saved: upgradeSaved(stored.saved ?? []),
  settings: { ...INITIAL.settings, ...stored.settings }
})

function show(changed: Partial<StoredValues>): void {
  values = { ...values, ...changed }
  for (const listener of listeners) listener()
}

export async function loadStorage(): Promise<void> {
  values = upToDate(await chrome.storage.local.get<Partial<StoredValues>>(null))
  // Another window's panel can save too; keep every open panel in step.
  chrome.storage.local.onChanged.addListener((changes) => {
    show(
      Object.fromEntries(
        Object.entries(changes).map(([key, { newValue }]) => [key, newValue])
      )
    )
  })
}

export function subscribeStored(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const getStored = <Key extends keyof StoredValues>(
  key: Key
): StoredValues[Key] => values[key]

export const useStored = <Key extends keyof StoredValues>(
  key: Key
): StoredValues[Key] => useSyncExternalStore(subscribeStored, () => values[key])

let lastWrite: Promise<unknown> = Promise.resolve()

/** One write after another, each from what is stored by then, so none is lost. */
export function store<Key extends keyof StoredValues>(
  key: Key,
  update: (current: StoredValues[Key]) => StoredValues[Key]
): Promise<void> {
  const write = lastWrite.then(async () => {
    const stored = await chrome.storage.local.get<Partial<StoredValues>>(key)
    const next = update(upToDate(stored)[key])
    await chrome.storage.local.set({ [key]: next })
    show({ [key]: next })
  })
  lastWrite = write.catch(() => null)
  return write
}

/** Recognition can place a line slightly differently on another visit. */
const SAME_LINE_SECONDS = 0.7

/** The line on its own, or the dialogue it was saved in. */
export function findSavedLine(
  saved: readonly SavedItem[],
  videoUrl: string,
  time: number
): SavedPassage | undefined {
  const here = saved.filter(
    (item): item is SavedPassage =>
      item.videoUrl === videoUrl &&
      (item.kind === "line" || item.kind === "dialogue")
  )
  return (
    here.find(
      (item) =>
        item.kind === "line" && Math.abs(item.time - time) < SAME_LINE_SECONDS
    ) ??
    here.find(
      (item) =>
        item.kind === "dialogue" &&
        time > item.time - SAME_LINE_SECONDS &&
        time < item.end
    )
  )
}

export const addSaved = (item: SavedItem): Promise<void> =>
  store("saved", (saved) => [
    ...saved.filter((existing) => existing.id !== item.id),
    item
  ])

export const dropSaved = (id: string): Promise<void> =>
  store("saved", (saved) => saved.filter((item) => item.id !== id))
