export interface NameRule {
  id: string
  /** How the name is written in the transcript. */
  name: string
  /** What Whisper writes instead. */
  heardAs: string[]
  /** Nicknames that stay as spoken, even when they contain a variant. */
  nicknames: string[]
}

export const DEFAULT_NAMES: NameRule[] = [
  { id: "taka", name: "Taka", heardAs: ["タカ", "たか"], nicknames: [] },
  {
    id: "toru",
    name: "Toru",
    heardAs: ["トール", "トオル", "とおる", "徹"],
    nicknames: []
  },
  {
    id: "ryota",
    name: "Ryota",
    heardAs: ["リョウタ", "りょうた", "亮太"],
    nicknames: []
  },
  {
    id: "tomoya",
    name: "Tomoya",
    heardAs: ["トモヤ", "ともや", "智也", "友谷"],
    nicknames: ["トモくん"]
  }
]

const REGEX_SPECIAL_CHARS = /[.*+?^${}()|[\]\\]/gu
/** One kanji or two kana: as likely a word (徹, たか) as a name. */
const AMBIGUOUS = /^(?:.|[\p{Script=Hiragana}\p{Script=Katakana}]{2})$/u
const HONORIFIC = "(?:さん|くん|君|ちゃん|さま|様|氏)"
const PARTICLE = "(?:は|が|も|と|の|に|を|って|から|です|だ)"
const BREAK = String.raw`(?:[、。！？!?\s「」『』…・,.]|$)`
const BEFORE = String.raw`(?<=^|[、。！？!?\s「」『』…・,.]|[はがもとのにをで])`

const escaped = (text: string) => text.replace(REGEX_SPECIAL_CHARS, "\\$&")

/**
 * Variants double as ordinary words (徹 in 徹夜, たか in でしたから), so one is
 * only replaced where a name can stand: before an honorific, or cut off on
 * both sides. Ambiguous ones need the honorific or a comma, the way people are
 * called out to.
 */
function variantPattern(variant: string): string {
  const after =
    AMBIGUOUS.test(variant)
      ? `(?=${HONORIFIC}|、)`
      : `(?=${HONORIFIC}|${PARTICLE}|${BREAK})`
  return `${BEFORE}${escaped(variant)}${after}`
}

/** A function that writes every known name the way the reader chose. */
export function nameCorrector(
  rules: readonly NameRule[]
): (text: string) => string {
  const nameByVariant = new Map<string, string>()
  const nicknames: string[] = []
  for (const rule of rules) {
    for (const variant of rule.heardAs) nameByVariant.set(variant, rule.name)
    nicknames.push(...rule.nicknames)
  }
  const patterns = [
    // First, so a nickname wins over a variant inside it.
    ...nicknames.map(escaped),
    ...[...nameByVariant.keys()]
      .sort((a, b) => b.length - a.length)
      .map(variantPattern)
  ]
  if (patterns.length === 0) return (text) => text
  const pattern = new RegExp(patterns.join("|"), "gu")
  return (text) =>
    text.replace(pattern, (match) => nameByVariant.get(match) ?? match)
}
