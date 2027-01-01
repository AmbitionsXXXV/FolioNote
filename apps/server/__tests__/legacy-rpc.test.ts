import { ORPCError, os } from "@orpc/server"
import { describe, expect, it } from "vite-plus/test"

import { createLegacyRpcHandler } from "../src/legacy-rpc"

const DAY = new Date("2026-01-02T03:04:05.000Z")

const handler = createLegacyRpcHandler({
  echo: os.handler(({ input }) => input),
  isDate: os.handler(
    ({ input }) => (input as { at: unknown }).at instanceof Date
  ),
  nothing: os.handler(() => undefined),
  values: os.handler(() => ({
    at: DAY,
    tags: new Set(["a"]),
    big: 10n,
    endless: Number.POSITIVE_INFINITY
  })),
  missing: os.handler(() => {
    throw new ORPCError("NOT_FOUND", { message: "gone", data: { at: DAY } })
  })
})

/** Sends what an oRPC v1.17 client sends; it posts `{}` when there is no input. */
const callAsV1 = async (procedure: string, body: unknown = {}) => {
  const { response } = await handler.handle(
    new Request(`http://localhost/rpc/${procedure}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    }),
    { prefix: "/rpc", context: {} }
  )
  return response
}

describe("legacy RPC handler", () => {
  it("reads and writes dates with v1's type numbers", async () => {
    const body = { json: { at: DAY.toISOString() }, meta: [[1, "at"]] }

    const isDate = await callAsV1("isDate", body)
    expect(await isDate?.json()).toEqual({ json: true })

    const echo = await callAsV1("echo", body)
    expect(await echo?.json()).toEqual(body)
  })

  it("writes the other value types the way v1 did", async () => {
    const response = await callAsV1("values")
    expect(await response?.json()).toEqual({
      json: { at: DAY.toISOString(), tags: ["a"], big: "10", endless: null },
      meta: [
        [1, "at"],
        [6, "tags"],
        [0, "big"]
      ]
    })
  })

  it("puts the HTTP status in error bodies, which v1 clients require", async () => {
    const response = await callAsV1("missing")
    expect(response?.status).toBe(404)
    expect(await response?.json()).toEqual({
      json: {
        defined: false,
        code: "NOT_FOUND",
        status: 404,
        message: "gone",
        data: { at: DAY.toISOString() }
      },
      meta: [[1, "data", "at"]]
    })
  })

  it("answers a call that returns nothing", async () => {
    const response = await callAsV1("nothing")
    expect(response?.status).toBe(200)
    expect(await response?.text()).toBe("")
  })

  it("leaves unknown procedures unmatched", async () => {
    expect(await callAsV1("nope")).toBeUndefined()
  })
})
