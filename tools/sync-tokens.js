/**
 * Writes apps/native/tokens.css from packages/ui/src/styles/tokens.css, where
 * FolioNote's colors are defined. Uniwind wants each theme inside a
 * `@variant`; web and the browser extension use `:root` and `.dark`.
 *
 * Run `vp run sync-tokens` after changing a color. `--check` only compares.
 */
import { readFileSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"

const root = resolve(import.meta.dirname, "..")
const source = resolve(root, "packages/ui/src/styles/tokens.css")
const target = resolve(root, "apps/native/tokens.css")

const css = readFileSync(source, "utf-8").replaceAll(/\/\*[\s\S]*?\*\//gu, "")

/** Custom properties set directly in the block that starts with `selector`. */
function tokensIn(selector) {
  const start = css.indexOf(`${selector} {`)
  if (start === -1) throw new Error(`No "${selector}" block in ${source}`)
  const block = css.slice(start, css.indexOf("}", start))
  const tokens = [...block.matchAll(/^\s*(--[\w-]+:[^;]+;)/gmu)]
  if (tokens.length === 0) throw new Error(`"${selector}" has no tokens`)
  return tokens.map(([, token]) => `      ${token}`).join("\n")
}

const output = `/* Written by tools/sync-tokens.js from packages/ui/src/styles/tokens.css.
   Change colors there, then run \`vp run sync-tokens\`. */
@layer theme {
  :root {
    @variant light {
${tokensIn(":root")}
    }

    @variant dark {
${tokensIn(".dark")}
    }
  }
}
`

if (process.argv.includes("--check")) {
  if (readFileSync(target, "utf-8") !== output) {
    console.error(
      "apps/native/tokens.css is out of date. Run `vp run sync-tokens`."
    )
    process.exitCode = 1
  }
} else {
  writeFileSync(target, output)
}
