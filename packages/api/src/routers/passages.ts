import { db, jpLexiconEntries, jpLexicons, savedPassages } from "@folionote/db"
import type { PassageLine } from "@folionote/db"
import { ORPCError } from "@orpc/server"
import { and, desc, eq, inArray, sql } from "drizzle-orm"
import { nanoid } from "nanoid"
import { z } from "zod"

import { protectedProcedure } from "../index"

const MAX_DIALOGUE_LINES = 300
const MAX_WHOLE_LINES = 5000
const MAX_LINE_CHARS = 1000
const MAX_WORDS_PER_LINE = 500
/** Lines a list card shows; the rest is only read on the passage's own page. */
const PREVIEW_LINES = 2

const Milliseconds = z.number().int().min(0).max(2_147_483_647)

const PassageLineInput = z
  .object({
    startMs: Milliseconds,
    endMs: Milliseconds,
    text: z.string().trim().min(1).max(MAX_LINE_CHARS),
    speaker: z.string().trim().min(1).max(100).optional(),
    translation: z.string().trim().min(1).max(MAX_LINE_CHARS).optional(),
    words: z
      .array(
        z.object({
          text: z.string().min(1).max(MAX_LINE_CHARS),
          baseForm: z.string().min(1).max(MAX_LINE_CHARS).optional(),
          ruby: z
            .array(
              z.object({
                text: z.string().min(1).max(MAX_LINE_CHARS),
                reading: z.string().min(1).max(MAX_LINE_CHARS).optional()
              })
            )
            .max(100)
            .optional()
        })
      )
      .max(MAX_WORDS_PER_LINE)
      .optional()
  })
  .refine((line) => line.endMs >= line.startMs, "A line ends before it starts")

const SourceUrl = z.url({ protocol: /^https$/ }).max(2048)

const SourceInput = z.object({
  sourceUrl: SourceUrl,
  sourceTitle: z.string().trim().min(1).max(500)
})

const SaveInput = SourceInput.extend({
  lines: z.array(PassageLineInput).min(1).max(MAX_DIALOGUE_LINES)
})

const SaveWholeInput = SourceInput.extend({
  lines: z.array(PassageLineInput).min(1).max(MAX_WHOLE_LINES),
  durationMs: Milliseconds,
  /** How much of the video has been recognized. */
  coveredMs: Milliseconds
})

const IdInput = z.object({ id: z.string().min(1).max(64) })

const ListInput = z.object({
  kind: z.enum(["line", "dialogue", "whole"]).optional(),
  sourceUrl: SourceUrl.optional(),
  offset: z.number().int().min(0).default(0),
  limit: z.number().int().min(1).max(200).default(50)
})

const summaryColumns = {
  id: savedPassages.id,
  kind: savedPassages.kind,
  sourceUrl: savedPassages.sourceUrl,
  sourceTitle: savedPassages.sourceTitle,
  startMs: savedPassages.startMs,
  endMs: savedPassages.endMs,
  durationMs: savedPassages.durationMs,
  coveredMs: savedPassages.coveredMs,
  lineCount: savedPassages.lineCount,
  createdAt: savedPassages.createdAt
}

/** Lines in playing order, and the stretch of the video they cover. */
function snapshot(input: PassageLine[]) {
  const lines = input.toSorted((a, b) => a.startMs - b.startMs)
  return {
    lines,
    lineCount: lines.length,
    startMs: Math.min(...lines.map((line) => line.startMs)),
    endMs: Math.max(...lines.map((line) => line.endMs))
  }
}

/**
 * passages.save - Keep one line, or several lines in a row as a dialogue.
 * Saving the same stretch again refreshes its text, so a client that never
 * heard back can simply send it once more.
 */
const savePassage = protectedProcedure
  .input(SaveInput)
  .handler(async ({ input, context }) => {
    const content = snapshot(input.lines)
    const [saved] = await db
      .insert(savedPassages)
      .values({
        id: nanoid(),
        userId: context.session.user.id,
        kind: content.lineCount === 1 ? "line" : "dialogue",
        sourceUrl: input.sourceUrl,
        sourceTitle: input.sourceTitle,
        ...content
      })
      .onConflictDoUpdate({
        target: [
          savedPassages.userId,
          savedPassages.sourceUrl,
          savedPassages.kind,
          savedPassages.startMs,
          savedPassages.endMs
        ],
        targetWhere: sql`${savedPassages.kind} <> 'whole'`,
        set: {
          sourceTitle: input.sourceTitle,
          lines: content.lines,
          lineCount: content.lineCount
        }
      })
      .returning({ id: savedPassages.id })
    if (!saved) throw new Error("Passage upsert returned no row")
    return saved
  })

/**
 * passages.saveWhole - Keep everything recognized of one video. There is one
 * per video: saving again after hearing more replaces it. Separate from `save`
 * so that it can get its own rules later.
 */
const saveWholePiece = protectedProcedure
  .input(SaveWholeInput)
  .handler(async ({ input, context }) => {
    const { durationMs, sourceTitle, sourceUrl } = input
    const content = {
      sourceTitle,
      durationMs,
      coveredMs: Math.min(input.coveredMs, durationMs),
      ...snapshot(input.lines)
    }
    const [saved] = await db
      .insert(savedPassages)
      .values({
        id: nanoid(),
        userId: context.session.user.id,
        kind: "whole",
        sourceUrl,
        ...content
      })
      .onConflictDoUpdate({
        target: [savedPassages.userId, savedPassages.sourceUrl],
        targetWhere: sql`${savedPassages.kind} = 'whole'`,
        set: content
      })
      .returning({ id: savedPassages.id })
    if (!saved) throw new Error("Whole piece upsert returned no row")
    return saved
  })

/** passages.list - The caller's passages, newest first, each with its opening lines. */
const listPassages = protectedProcedure
  .input(ListInput)
  .handler(async ({ input, context }) => {
    const found = await db
      .select({
        ...summaryColumns,
        preview: sql<
          PassageLine[]
        >`jsonb_path_query_array(${savedPassages.lines}, ${`$[0 to ${PREVIEW_LINES - 1}]`}::jsonpath)`
      })
      .from(savedPassages)
      .where(
        and(
          eq(savedPassages.userId, context.session.user.id),
          input.kind ? eq(savedPassages.kind, input.kind) : undefined,
          input.sourceUrl
            ? eq(savedPassages.sourceUrl, input.sourceUrl)
            : undefined
        )
      )
      .orderBy(desc(savedPassages.createdAt), desc(savedPassages.id))
      .offset(input.offset)
      .limit(input.limit + 1)
    return {
      passages: found.slice(0, input.limit),
      nextOffset: found.length > input.limit ? input.offset + input.limit : null
    }
  })

/** Dictionary forms in these lines that are in the caller's notebook. */
async function notebookWordsIn(
  lines: PassageLine[],
  userId: string
): Promise<string[]> {
  const baseForms = new Set(
    lines.flatMap((line) =>
      (line.words ?? []).map((word) => word.baseForm ?? word.text)
    )
  )
  if (baseForms.size === 0) return []
  const saved = await db
    .selectDistinct({ baseForm: jpLexiconEntries.baseForm })
    .from(jpLexiconEntries)
    .innerJoin(jpLexicons, eq(jpLexicons.id, jpLexiconEntries.lexiconId))
    .where(
      and(
        eq(jpLexicons.userId, userId),
        eq(jpLexicons.kind, "notebook"),
        inArray(jpLexiconEntries.baseForm, [...baseForms])
      )
    )
  return saved.map(({ baseForm }) => baseForm)
}

/** passages.get - One passage with all its lines. */
const getPassage = protectedProcedure
  .input(IdInput)
  .handler(async ({ input, context }) => {
    const userId = context.session.user.id
    const [passage] = await db
      .select({ ...summaryColumns, lines: savedPassages.lines })
      .from(savedPassages)
      .where(
        and(eq(savedPassages.id, input.id), eq(savedPassages.userId, userId))
      )
      .limit(1)
    if (!passage) {
      throw new ORPCError("NOT_FOUND", { message: "Passage not found" })
    }
    return {
      passage,
      notebookWords: await notebookWordsIn(passage.lines, userId)
    }
  })

/** passages.remove - Drop a saved passage; notebook words stay. */
const removePassage = protectedProcedure
  .input(IdInput)
  .handler(async ({ input, context }) => {
    const [removed] = await db
      .delete(savedPassages)
      .where(
        and(
          eq(savedPassages.id, input.id),
          eq(savedPassages.userId, context.session.user.id)
        )
      )
      .returning({ id: savedPassages.id })
    if (!removed) {
      throw new ORPCError("NOT_FOUND", { message: "Passage not found" })
    }
    return removed
  })

export const passagesRouter = {
  save: savePassage,
  saveWhole: saveWholePiece,
  list: listPassages,
  get: getPassage,
  remove: removePassage
}
