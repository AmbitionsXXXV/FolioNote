import { relations, sql } from "drizzle-orm"
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex
} from "drizzle-orm/pg-core"

import { user } from "./auth"

/** 一句里的一个词：原文；词典形（和原文不同时才有）；逐段假名 */
export interface PassageWord {
  text: string
  baseForm?: string
  ruby?: { text: string; reading?: string }[]
}

export interface PassageLine {
  startMs: number
  endMs: number
  text: string
  speaker?: string
  translation?: string
  words?: PassageWord[]
}

/**
 * saved_passages - 收藏的句子、对话和整篇
 *
 * 存的是收藏那一刻的文字快照，不引用 study_segments：重新导入字幕会删掉
 * 那边的句子，收藏不能跟着丢。同一个来源的整篇只有一份，再收藏就更新它。
 */
export const savedPassages = pgTable(
  "saved_passages",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["line", "dialogue", "whole"] }).notNull(),
    sourceUrl: text("source_url").notNull(),
    sourceTitle: text("source_title").notNull(),
    startMs: integer("start_ms").notNull(),
    /** 旧版扩展存的句子没有结束时间，这时等于 start_ms */
    endMs: integer("end_ms").notNull(),
    /** 只有整篇有：视频总长，和已经听写到的时长 */
    durationMs: integer("duration_ms"),
    coveredMs: integer("covered_ms"),
    lineCount: integer("line_count").notNull(),
    lines: jsonb("lines").$type<PassageLine[]>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull()
  },
  (table) => [
    uniqueIndex("saved_passages_whole_unique")
      .on(table.userId, table.sourceUrl)
      .where(sql`${table.kind} = 'whole'`),
    uniqueIndex("saved_passages_range_unique")
      .on(table.userId, table.sourceUrl, table.kind, table.startMs, table.endMs)
      .where(sql`${table.kind} <> 'whole'`),
    index("saved_passages_user_kind_created_idx").on(
      table.userId,
      table.kind,
      table.createdAt
    ),
    check(
      "saved_passages_kind_check",
      sql`${table.kind} in ('line', 'dialogue', 'whole')`
    ),
    check("saved_passages_time_check", sql`${table.endMs} >= ${table.startMs}`)
  ]
)

export const savedPassagesRelations = relations(savedPassages, ({ one }) => ({
  user: one(user, { fields: [savedPassages.userId], references: [user.id] })
}))
