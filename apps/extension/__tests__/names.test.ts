import { describe, expect, it } from "vite-plus/test"

import { DEFAULT_NAMES, nameCorrector } from "../src/panel/names"

const correct = nameCorrector(DEFAULT_NAMES)

describe("nameCorrector", () => {
  it.each([
    ["トールさん、お願いします", "Toruさん、お願いします"],
    ["今日はトモヤと来ました", "今日はTomoyaと来ました"],
    ["友谷です", "Tomoyaです"],
    ["徹さんが来た", "Toruさんが来た"],
    ["たか、どう思う？", "Taka、どう思う？"],
    ["リョウタ", "Ryota"]
  ])("writes the name in %s", (heard, written) => {
    expect(correct(heard)).toBe(written)
  })

  it.each([
    "昨日は徹夜でした",
    "楽しかったから",
    "そうでしたか、なるほど",
    "ホットールは無理",
    "トモくんも一緒に行った"
  ])("leaves %s alone", (text) => {
    expect(correct(text)).toBe(text)
  })

  it("keeps a nickname that contains a variant", () => {
    const rules = [
      {
        id: "1",
        name: "Toru",
        heardAs: ["トール"],
        nicknames: ["トールちゃん"]
      }
    ]
    expect(nameCorrector(rules)("トールちゃんとトールさん")).toBe(
      "トールちゃんとToruさん"
    )
  })

  it("changes nothing without rules", () => {
    expect(nameCorrector([])("トールさん")).toBe("トールさん")
  })
})
