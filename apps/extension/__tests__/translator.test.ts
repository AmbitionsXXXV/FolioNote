import { describe, expect, it } from "vite-plus/test"

import { chatTarget, DEFAULT_TRANSLATE } from "../src/panel/services"
import { readTranslations } from "../src/panel/translator"

describe("readTranslations", () => {
  it("reads plain and fenced JSON", () => {
    const reply = '{"translations":["你好","再见"]}'
    expect(readTranslations(reply, 2)).toEqual(["你好", "再见"])
    expect(readTranslations(`\`\`\`json\n${reply}\n\`\`\``, 2)).toEqual([
      "你好",
      "再见"
    ])
  })

  it("rejects a reply that doesn't match the lines one to one", () => {
    expect(readTranslations('{"translations":["你好"]}', 2)).toBeNull()
    expect(readTranslations('{"translations":[1,2]}', 2)).toBeNull()
    expect(readTranslations("你好", 1)).toBeNull()
  })
})

describe("chatTarget", () => {
  const keys = { gemini: "", openai: "test-key" }
  const local = { url: "http://localhost:11434/v1/", model: "" }

  it("is null until the chosen service has what it needs", () => {
    expect(chatTarget(DEFAULT_TRANSLATE, keys, local)).toBeNull()
    expect(
      chatTarget({ ...DEFAULT_TRANSLATE, service: "local" }, keys, local)
    ).toBeNull()
  })

  it("sends each service to its own address", () => {
    const openai = chatTarget(
      { ...DEFAULT_TRANSLATE, service: "openai" },
      keys,
      local
    )
    expect(openai?.url).toBe("https://api.openai.com/v1/chat/completions")
    const onThisMac = chatTarget(
      { ...DEFAULT_TRANSLATE, service: "local" },
      keys,
      { ...local, model: "qwen3:8b" }
    )
    expect(onThisMac).toEqual({
      url: "http://localhost:11434/v1/chat/completions",
      headers: {},
      model: "qwen3:8b"
    })
  })
})
