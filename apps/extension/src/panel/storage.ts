import { useSyncExternalStore } from "react"

import { DEFAULT_NAMES } from "./names"
import type { NameRule } from "./names"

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

export interface SavedLine extends SavedBase {
  kind: "line"
  text: string
}

export type SavedItem = SavedWord | SavedLine

export interface Settings {
  furigana: boolean
  listenFirst: boolean
  pauseEachLine: boolean
}

interface StoredValues {
  names: NameRule[]
  saved: SavedItem[]
  settings: Settings
}

const INITIAL: StoredValues = {
  names: DEFAULT_NAMES,
  saved: [],
  settings: { furigana: true, listenFirst: false, pauseEachLine: false }
}

let values = INITIAL
const listeners = new Set<() => void>()

export async function loadStorage(): Promise<void> {
  values = { ...INITIAL, ...(await chrome.storage.local.get(null)) }
  // Another window's panel can save too; keep every open panel in step.
  chrome.storage.local.onChanged.addListener((changes) => {
    const changed = Object.fromEntries(
      Object.entries(changes).map(([key, { newValue }]) => [key, newValue])
    )
    values = { ...values, ...changed }
    for (const listener of listeners) listener()
  })
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const useStored = <Key extends keyof StoredValues>(
  key: Key
): StoredValues[Key] => useSyncExternalStore(subscribe, () => values[key])

export async function store<Key extends keyof StoredValues>(
  key: Key,
  update: (current: StoredValues[Key]) => StoredValues[Key]
): Promise<void> {
  await chrome.storage.local.set({ [key]: update(values[key]) })
}

/** Recognition can place a line slightly differently on another visit. */
const SAME_LINE_SECONDS = 0.7

export const findSavedLine = (
  saved: readonly SavedItem[],
  videoUrl: string,
  time: number
): SavedLine | undefined =>
  saved.find(
    (item): item is SavedLine =>
      item.kind === "line" &&
      item.videoUrl === videoUrl &&
      Math.abs(item.time - time) < SAME_LINE_SECONDS
  )

export const addSaved = (item: SavedItem): Promise<void> =>
  store("saved", (saved) => [
    ...saved.filter((existing) => existing.id !== item.id),
    item
  ])

export const dropSaved = (id: string): Promise<void> =>
  store("saved", (saved) => saved.filter((item) => item.id !== id))
