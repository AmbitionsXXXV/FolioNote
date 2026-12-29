import type { TimeRange } from "../shared/timeline"
import type { NameRule } from "./names"
import type { TranscriptLine } from "./transcript"

/** What a voice sounds like, as a vector of length 1. */
export type Voice = readonly number[]

/** Someone talking without a break, and how they sounded. */
export interface Turn extends TimeRange {
  voice: Voice
}

/** Known voices by the id of the person. */
export type KnownVoices = Readonly<Record<string, Voice[]>>

export interface Speaker {
  label: string
  /** The person behind the voice; null until the reader has said who it is. */
  nameId: string | null
  voice: Voice
}

export interface VoiceGroup {
  turns: Turn[]
  voice: Voice
}

/** Turns are one person's while their voices are at least this alike. */
const SAME_SPEAKER = 0.5
/** Shorter turns say too little about a voice to decide who is there. */
const CLEAR_TURN_SECONDS = 1
/** Someone heard for less than this is more likely a badly heard other. */
const SMALLEST_GROUP_SECONDS = 5
/** Room for the same person in another episode, hoarse or on a phone line. */
const SAMPLES_PER_PERSON = 5

/** The same voice, give or take the turns heard since. */
const NEARLY_EQUAL = 0.95

const lengthOf = ({ start, end }: TimeRange): number => end - start

const totalLength = (turns: readonly Turn[]): number =>
  turns.reduce((total, turn) => total + lengthOf(turn), 0)

function likeness(a: Voice, b: Voice): number {
  let sum = 0
  // Runs half a million times for a long episode; iterators are too slow here.
  for (let index = 0; index < a.length; index += 1) {
    sum += (a[index] ?? 0) * (b[index] ?? 0)
  }
  return sum
}

function averageVoice(turns: readonly Turn[]): Voice {
  const sum: number[] = Array.from({ length: turns[0]?.voice.length ?? 0 })
  sum.fill(0)
  for (const turn of turns) {
    const weight = lengthOf(turn)
    for (const [index, value] of turn.voice.entries()) {
      sum[index] = (sum[index] ?? 0) + value * weight
    }
  }
  const size = Math.hypot(...sum) || 1
  return sum.map((value) => value / size)
}

function mostAlike<Item extends { voice: Voice }>(
  items: readonly Item[],
  voice: Voice
): { item: Item; likeness: number } | null {
  let best: { item: Item; likeness: number } | null = null
  for (const item of items) {
    const value = likeness(item.voice, voice)
    if (!best || value > best.likeness) best = { item, likeness: value }
  }
  return best
}

/**
 * Joins the two most alike groups until none are alike enough. How alike two
 * groups are is the average over their turns, weighted by length, so one odd
 * turn doesn't tie two people together.
 */
function joinAlike(turns: readonly Turn[]): Turn[][] {
  const groups = turns.map((turn) => [turn])
  const weights = turns.map(lengthOf)
  const alike = turns.map((turn, row) =>
    Float32Array.from(turns.slice(0, row), (other) =>
      likeness(turn.voice, other.voice)
    )
  )
  const between = (a: number, b: number): number =>
    (a > b ? alike[a]?.[b] : alike[b]?.[a]) ?? 0
  const alive = new Set(turns.keys())
  const closestTo = (group: number): number => {
    let closest = -1
    for (const other of alive) {
      if (
        other !== group &&
        (closest === -1 || between(group, other) > between(group, closest))
      ) {
        closest = other
      }
    }
    return closest
  }
  const closest = turns.map((_, index) => closestTo(index))

  while (alive.size > 1) {
    let a = -1
    let best = SAME_SPEAKER
    for (const group of alive) {
      const value = between(group, closest[group] ?? group)
      if (value >= best) {
        a = group
        best = value
      }
    }
    if (a === -1) break
    const b = closest[a] ?? a
    const weightA = weights[a] ?? 0
    const weightB = weights[b] ?? 0
    alive.delete(b)
    groups[a]?.push(...(groups[b] ?? []))
    weights[a] = weightA + weightB
    for (const other of alive) {
      if (other === a) continue
      const joined =
        (between(a, other) * weightA + between(b, other) * weightB) /
        (weightA + weightB)
      const row = alike[Math.max(a, other)]
      if (row) row[Math.min(a, other)] = joined
    }
    // An average is never above both parts, so only these can have changed.
    for (const group of alive) {
      if (group === a || closest[group] === a || closest[group] === b) {
        closest[group] = closestTo(group)
      }
    }
  }
  return [...alive].map((group) => groups[group] ?? [])
}

/** One group per person, worked out anew from everything heard so far. */
export function groupTurns(turns: readonly Turn[]): VoiceGroup[] {
  const clear = turns.filter((turn) => lengthOf(turn) >= CLEAR_TURN_SECONDS)
  const joined = joinAlike(clear).toSorted(
    (a, b) => totalLength(b) - totalLength(a)
  )
  const large = joined.filter(
    (group, index) =>
      index === 0 || totalLength(group) >= SMALLEST_GROUP_SECONDS
  )
  const groups = large.map((group) => ({
    turns: [...group],
    voice: averageVoice(group)
  }))
  const placed = new Set(large.flat())
  for (const turn of turns) {
    if (!placed.has(turn)) {
      mostAlike(groups, turn.voice)?.item.turns.push(turn)
    }
  }
  return groups
}

const overlap = (a: TimeRange, b: TimeRange): number =>
  Math.min(a.end, b.end) - Math.max(a.start, b.start)

/** Who says each line, by the time the line starts. */
export function speakersOfLines(
  lines: readonly TranscriptLine[],
  groups: readonly VoiceGroup[],
  names: readonly NameRule[],
  known: KnownVoices
): Map<number, Speaker> {
  const samples = names.flatMap(({ id, name }) =>
    (known[id] ?? []).map((voice) => ({ id, name, voice }))
  )
  const groupOf = new Map<number, VoiceGroup>()
  for (const line of lines) {
    let longest = 0
    for (const group of groups) {
      let shared = 0
      for (const turn of group.turns) {
        shared += Math.max(0, overlap(line, turn))
      }
      if (shared > longest) {
        longest = shared
        groupOf.set(line.start, group)
      }
    }
  }

  const speakers = new Map<VoiceGroup, Speaker>()
  const heard = new Set<string>()
  // In the order they are first heard, which is how strangers are numbered.
  for (const group of groupOf.values()) {
    if (speakers.has(group)) continue
    const person = mostAlike(samples, group.voice)
    const isKnown = person !== null && person.likeness >= SAME_SPEAKER
    const nameId = isKnown ? person.item.id : null
    heard.add(nameId ?? `stranger ${speakers.size}`)
    speakers.set(group, {
      label: isKnown ? person.item.name : `说话人 ${heard.size}`,
      nameId,
      voice: group.voice
    })
  }
  return new Map(
    [...groupOf].flatMap(([start, group]) => {
      const speaker = speakers.get(group)
      return speaker ? [[start, speaker] as const] : []
    })
  )
}

/** Remembers how someone sounds, on top of what is already known of them. */
export const rememberVoice = (
  known: KnownVoices,
  nameId: string,
  voice: Voice
): KnownVoices => ({
  ...Object.fromEntries(
    // Whoever this voice was taken for before no longer has it.
    Object.entries(known).map(([id, voices]) => [
      id,
      voices.filter((other) => likeness(other, voice) < NEARLY_EQUAL)
    ])
  ),
  [nameId]: [voice, ...(known[nameId] ?? [])].slice(0, SAMPLES_PER_PERSON)
})
