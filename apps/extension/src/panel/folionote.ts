import type { AppRouterClient } from "@folionote/api/routers/index"
import { createORPCClient, ORPCError } from "@orpc/client"
import { RPCLink } from "@orpc/client/fetch"

const SERVER_URL = import.meta.env.VITE_SERVER_URL as string
export const SIGN_IN_URL = "https://web.folionote.xyz/login"
const MAX_MEANINGS = 3

/** Uses the browser's own FolioNote sign-in; the extension stores no login. */
const client: AppRouterClient = createORPCClient(
  new RPCLink({
    origin: SERVER_URL,
    url: "/rpc/v2",
    fetch: (request, init) =>
      globalThis.fetch(request, { ...init, credentials: "include" })
  })
)

export interface WordToSave {
  headword: string
  reading: string | null
  baseForm: string
  pos: string
  sentence: string
}

export const isSignedOut = (error: unknown): boolean =>
  error instanceof ORPCError && error.code === "UNAUTHORIZED"

/** The word bank lists する verbs under the noun: 散歩, not 散歩する. */
const SURU_VERB = /^(.+)する$/

async function findMeaning(
  query: string,
  reading: string | null
): Promise<string | null> {
  const { words } = await client.japanese.search({ query, limit: 10 })
  const sameWord = words.filter((word) => word.word === query)
  const match =
    sameWord.find((word) => word.reading === reading) ??
    sameWord[0] ??
    words.find((word) => word.reading === query)
  if (!match) return null
  const meanings = match.meaningsZh?.length
    ? match.meaningsZh
    : match.meaningsEn
  return meanings.slice(0, MAX_MEANINGS).join("；") || null
}

/** Chinese meaning from the word bank, English when it has no Chinese; null if unknown. */
export async function lookUpMeaning(
  baseForm: string,
  reading: string | null
): Promise<string | null> {
  const meaning = await findMeaning(baseForm, reading)
  const noun = SURU_VERB.exec(baseForm)?.[1]
  return meaning ?? (noun ? findMeaning(noun, null) : null)
}

/**
 * Puts a word into the reader's notebook. Returns the entry to remove if the
 * reader changes their mind, or null when the word was there before.
 */
export async function saveWord(word: WordToSave): Promise<number | null> {
  const { sentence, ...details } = word
  const saved = await client.japanese.notebook.save({
    ...details,
    meaningLanguage: "zh",
    context: { sentence }
  })
  return saved.alreadySaved ? null : saved.entryId
}

export async function removeWord(entryId: number): Promise<void> {
  try {
    await client.japanese.notebook.remove({ entryId })
  } catch (error) {
    // Already removed in the app: the outcome the reader asked for.
    if (error instanceof ORPCError && error.code === "NOT_FOUND") return
    throw error
  }
}

type PassageInput = Parameters<AppRouterClient["passages"]["save"]>[0]
export type PassageLine = PassageInput["lines"][number]
export type PassageSummary = Awaited<
  ReturnType<AppRouterClient["passages"]["list"]>
>["passages"][number]

const PASSAGES_PER_VIDEO = 200

/** Keeps one line, or several as a dialogue; returns its id. */
export async function savePassage(passage: PassageInput): Promise<string> {
  const { id } = await client.passages.save(passage)
  return id
}

export async function saveWholePiece(
  passage: Parameters<AppRouterClient["passages"]["saveWhole"]>[0]
): Promise<string> {
  const { id } = await client.passages.saveWhole(passage)
  return id
}

export async function listPassages(
  sourceUrl: string
): Promise<PassageSummary[]> {
  const { passages } = await client.passages.list({
    sourceUrl,
    limit: PASSAGES_PER_VIDEO
  })
  return passages
}

export async function removePassage(id: string): Promise<void> {
  try {
    await client.passages.remove({ id })
  } catch (error) {
    if (error instanceof ORPCError && error.code === "NOT_FOUND") return
    throw error
  }
}
