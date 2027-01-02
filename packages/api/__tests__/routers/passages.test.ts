import { call, ORPCError } from "@orpc/server"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"

import { appRouter } from "../../src/routers"
import { passagesRouter } from "../../src/routers/passages"
import { createMockContext, createMockSession } from "../mocks/context"

// Compile real Drizzle queries against a recording driver; never open a database.
const query = vi.hoisted(() =>
  vi.fn(async (_sql: string, _params: unknown[]) => ({
    rows: [] as unknown[][]
  }))
)
vi.mock("@folionote/db", async (importOriginal) => {
  const original = await importOriginal<typeof import("@folionote/db")>()
  const { drizzle } = await import("drizzle-orm/pg-proxy")
  return { ...original, db: drizzle(query) }
})

const passages = passagesRouter
const authed = () =>
  createMockContext({ session: createMockSession({ user: { id: "owner-a" } }) })
const source = {
  sourceUrl: "https://example.com/movies/1",
  sourceTitle: "Podcast"
}
const line = (startMs: number, text = "こんにちは") => ({
  startMs,
  endMs: startMs + 1000,
  text
})

const expectOrpcCode = async (promise: Promise<unknown>, code: string) => {
  const error = await promise.then(() => null).catch((error: unknown) => error)
  expect(error).toBeInstanceOf(ORPCError)
  expect((error as ORPCError<string, unknown>).code).toBe(code)
}

afterEach(() => {
  query.mockReset()
  query.mockResolvedValue({ rows: [] })
})

describe("passages API", () => {
  it("is mounted under passages", () => {
    expect(appRouter.passages).toBe(passages)
  })

  it("rejects callers without a session", async () => {
    await expectOrpcCode(
      call(passages.list, {}, { context: createMockContext() }),
      "UNAUTHORIZED"
    )
  })

  it("saves one line as a line and several as a dialogue in playing order", async () => {
    query.mockResolvedValue({ rows: [["p-1"]] })
    await call(
      passages.save,
      { ...source, lines: [line(5000)] },
      { context: authed() }
    )
    await call(
      passages.save,
      { ...source, lines: [line(9000, "二"), line(5000, "一")] },
      { context: authed() }
    )
    const [one, several] = query.mock.calls.map(([, params]) => params)
    expect(one).toEqual(expect.arrayContaining(["owner-a", "line", 5000, 6000]))
    expect(several).toEqual(
      expect.arrayContaining(["owner-a", "dialogue", 5000, 10_000, 2])
    )
    const stored = several?.find(
      (value) => typeof value === "string" && value.startsWith("[")
    )
    expect(JSON.parse(stored as string)).toEqual([
      line(5000, "一"),
      line(9000, "二")
    ])
  })

  it("replaces the one whole piece of a video", async () => {
    query.mockResolvedValue({ rows: [["p-1"]] })
    await call(
      passages.saveWhole,
      { ...source, lines: [line(0)], durationMs: 60_000, coveredMs: 61_000 },
      { context: authed() }
    )
    const [sql, params] = query.mock.calls[0] ?? []
    expect(sql).toContain('on conflict ("user_id","source_url")')
    // Rounding can put the covered time past the end of the video.
    expect(params).not.toContain(61_000)
  })

  it("rejects links that aren't https and lines that end before they start", async () => {
    await expectOrpcCode(
      call(
        passages.save,
        {
          ...source,
          sourceUrl: "http://example.com/movies/1",
          lines: [line(0)]
        },
        { context: authed() }
      ),
      "BAD_REQUEST"
    )
    await expectOrpcCode(
      call(
        passages.save,
        { ...source, lines: [{ startMs: 2, endMs: 1, text: "あ" }] },
        { context: authed() }
      ),
      "BAD_REQUEST"
    )
    expect(query).not.toHaveBeenCalled()
  })

  it("only reads and removes the caller's own passages", async () => {
    for (const procedure of [passages.get, passages.remove]) {
      await expectOrpcCode(
        call(procedure, { id: "foreign" }, { context: authed() }),
        "NOT_FOUND"
      )
      expect(query.mock.lastCall?.[1]).toEqual(
        expect.arrayContaining(["foreign", "owner-a"])
      )
    }
  })
})
