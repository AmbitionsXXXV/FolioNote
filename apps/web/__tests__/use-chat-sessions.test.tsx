import { act, renderHook, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import type { ChatSessionSummary } from "@/features/knowledge/types"
import { useChatSessions } from "@/hooks/use-chat-sessions"

const createdAt = "2026-01-01T00:00:00.000Z"

const newChat: ChatSessionSummary = {
  chatId: "new-chat",
  userId: "user",
  title: "",
  messageCount: 0,
  lastMessagePreview: "",
  lastMessageAt: null,
  lastOpenedAt: createdAt,
  updatedAt: createdAt,
  createdAt
}

describe("useChatSessions without any chats", () => {
  let chats: ChatSessionSummary[] = []
  let createCount = 0

  beforeEach(() => {
    chats = []
    createCount = 0
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method === "POST") {
          createCount += 1
          chats = [newChat]
          return Response.json({ chatId: newChat.chatId })
        }
        return Response.json({ chats })
      })
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it("leaves creating the first chat to the page", async () => {
    const { result } = renderHook(() => useChatSessions())

    await waitFor(() => expect(result.current.isLoading).toBe(false))
    expect(createCount).toBe(0)
    expect(result.current.selectedChatId).toBeNull()
  })

  it("lists a new chat once when a refresh already added it", async () => {
    const { result } = renderHook(() => useChatSessions())
    await waitFor(() => expect(result.current.isLoading).toBe(false))

    chats = [newChat]
    await act(() => result.current.refreshSessions({ silent: true }))
    // Keep the refresh after creation from hiding a duplicate
    vi.mocked(fetch).mockImplementation((_url, init) =>
      init?.method === "POST"
        ? Promise.resolve(Response.json({ chatId: newChat.chatId }))
        : new Promise<Response>(() => undefined)
    )
    await act(async () => {
      await result.current.createChat()
    })

    expect(result.current.sessions.map((s) => s.chatId)).toEqual(["new-chat"])
  })
})
