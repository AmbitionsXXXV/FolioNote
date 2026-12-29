import { act, renderHook, waitFor } from "@testing-library/react"
import type { UIMessage } from "ai"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import {
  clearCachedMessages,
  useKnowledgeChat
} from "@/hooks/use-knowledge-chat"

const message = (id: string, text: string): UIMessage => ({
  id,
  role: "user",
  parts: [{ type: "text", text }]
})

const chatResponse = (chatId: string, messages: UIMessage[]) =>
  Response.json({ chatId, title: chatId, messages })

const renderChat = () =>
  renderHook(
    ({ chatId }: { chatId: string }) =>
      useKnowledgeChat({
        chatId,
        provider: "openai",
        apiKey: "",
        model: "test-model"
      }),
    { initialProps: { chatId: "" } }
  )

const texts = (result: ReturnType<typeof renderChat>["result"]) =>
  result.current.messages.map((item) => item.content)

describe("useKnowledgeChat loading a saved chat", () => {
  const pending = new Map<string, (response: Response) => void>()

  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (url: string) =>
          new Promise<Response>((resolve) => {
            pending.set(url.split("/").at(-1) ?? "", resolve)
          })
      )
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    pending.clear()
    clearCachedMessages("chat-a")
    clearCachedMessages("chat-b")
  })

  it("shows the messages when the chat changed after loading started", async () => {
    const { result, rerender } = renderChat()
    const { loadMessages } = result.current

    rerender({ chatId: "chat-a" })
    await act(async () => {
      const loading = loadMessages("chat-a")
      pending.get("chat-a")?.(chatResponse("chat-a", [message("1", "hello a")]))
      await loading
    })

    await waitFor(() => expect(texts(result)).toEqual(["hello a"]))
    expect(result.current.chatId).toBe("chat-a")
  })

  it("ignores a slow response for a chat the user has left", async () => {
    const { result, rerender } = renderChat()

    rerender({ chatId: "chat-a" })
    const loadingA = result.current.loadMessages("chat-a")
    rerender({ chatId: "chat-b" })
    const loadingB = result.current.loadMessages("chat-b")

    await act(async () => {
      pending.get("chat-b")?.(chatResponse("chat-b", [message("2", "hello b")]))
      await loadingB
      pending.get("chat-a")?.(chatResponse("chat-a", [message("1", "hello a")]))
      await loadingA
    })

    await waitFor(() => expect(texts(result)).toEqual(["hello b"]))
    expect(result.current.chatId).toBe("chat-b")
  })

  it("shows cached messages right away when returning to a chat", async () => {
    const { result, rerender } = renderChat()

    rerender({ chatId: "chat-a" })
    await act(async () => {
      const loading = result.current.loadMessages("chat-a")
      pending.get("chat-a")?.(chatResponse("chat-a", [message("1", "hello a")]))
      await loading
    })
    rerender({ chatId: "chat-b" })
    await waitFor(() => expect(texts(result)).toEqual([]))

    rerender({ chatId: "chat-a" })
    act(() => {
      result.current.restoreFromCache("chat-a")
    })

    await waitFor(() => expect(texts(result)).toEqual(["hello a"]))
  })
})
