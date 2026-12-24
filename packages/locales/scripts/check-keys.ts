#!/usr/bin/env tsx
/**
 * CI script to check that all locale files have consistent keys.
 * Run with: pnpm run check-keys
 *
 * This script dynamically loads all locale files from the resources directory
 * and validates that all locales have consistent keys with the default locale (en-US).
 *
 * Plural forms (`days_one`, `days_other`) count as one key, because languages need
 * different forms. i18next falls back to the plain key (`days`), so that counts too.
 */

import { readdirSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = import.meta.dirname
const resourcesDir = resolve(__dirname, "../src/resources")
const DEFAULT_LOCALE = "en-US"
const PLURAL_SUFFIX_RE = /_(?:zero|one|two|few|many|other)$/u

interface JsonObject {
  [key: string]: string | JsonObject
}
interface LocaleData {
  name: string
  keys: string[]
}

function getAllKeys(obj: JsonObject, prefix = ""): string[] {
  const keys: string[] = []

  for (const key of Object.keys(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key
    const value = obj[key]

    if (typeof value === "object" && value !== null) {
      keys.push(...getAllKeys(value as JsonObject, fullKey))
    } else {
      keys.push(fullKey)
    }
  }

  return keys.toSorted()
}

/** Returns `days` for `days_one` when `days_other` exists; other keys are unchanged. */
function getBaseKey(key: string, keys: Set<string>): string {
  const base = key.replace(PLURAL_SUFFIX_RE, "")
  return keys.has(`${base}_other`) ? base : key
}

function getBaseKeys(keys: string[]): string[] {
  const keySet = new Set(keys)
  return [...new Set(keys.map((key) => getBaseKey(key, keySet)))]
}

/** Plural forms the locale's language needs but the file lacks, with no plain key to fall back to. */
function findMissingPluralForms({ name, keys }: LocaleData): string[] {
  const keySet = new Set(keys)
  const { pluralCategories } = new Intl.PluralRules(name).resolvedOptions()

  return getBaseKeys(keys)
    .filter((base) => keySet.has(`${base}_other`) && !keySet.has(base))
    .flatMap((base) =>
      pluralCategories.map((category) => `${base}_${category}`)
    )
    .filter((key) => !keySet.has(key))
}

function findDifferences(
  sourceKeys: string[],
  targetKeys: string[]
): { missing: string[]; extra: string[] } {
  const sourceSet = new Set(sourceKeys)
  const targetSet = new Set(targetKeys)

  const missing = sourceKeys.filter((key) => !targetSet.has(key))
  const extra = targetKeys.filter((key) => !sourceSet.has(key))

  return { missing, extra }
}

async function loadLocales(): Promise<LocaleData[]> {
  const files = readdirSync(resourcesDir).filter((file) =>
    file.endsWith(".json")
  )
  const locales: LocaleData[] = []

  for (const file of files) {
    const name = file.replace(".json", "")
    const filePath = join(resourcesDir, file)
    const data = await import(filePath)
    const keys = getAllKeys(data.default as JsonObject)
    locales.push({ name, keys })
  }

  return locales
}

function printLocaleStats(locales: LocaleData[]): void {
  console.log("\n📊 Locale Key Check\n")
  for (const locale of locales) {
    console.log(`${locale.name}: ${locale.keys.length} keys`)
  }
  console.log()
}

function printMissingKeys(localeName: string, missing: string[]): void {
  console.error(`❌ Missing in ${localeName} (${missing.length}):`)
  for (const key of missing) {
    console.error(`   - ${key}`)
  }
  console.log()
}

function printExtraKeys(
  localeName: string,
  defaultName: string,
  extra: string[]
): void {
  console.error(
    `❌ Extra in ${localeName} (not in ${defaultName}) (${extra.length}):`
  )
  for (const key of extra) {
    console.error(`   - ${key}`)
  }
  console.log()
}

function validateLocale(
  locale: LocaleData,
  defaultLocale: LocaleData
): boolean {
  const { missing, extra } = findDifferences(
    getBaseKeys(defaultLocale.keys),
    getBaseKeys(locale.keys)
  )
  missing.push(...findMissingPluralForms(locale))
  let hasErrors = false

  if (missing.length > 0) {
    hasErrors = true
    printMissingKeys(locale.name, missing)
  }

  if (extra.length > 0) {
    hasErrors = true
    printExtraKeys(locale.name, defaultLocale.name, extra)
  }

  return hasErrors
}

async function main() {
  const locales = await loadLocales()

  if (locales.length === 0) {
    console.error("❌ No locale files found in resources directory\n")
    process.exit(1)
  }

  const defaultLocale = locales.find((l) => l.name === DEFAULT_LOCALE)
  if (!defaultLocale) {
    console.error(`❌ Default locale (${DEFAULT_LOCALE}) not found\n`)
    process.exit(1)
  }

  printLocaleStats(locales)

  let hasErrors = false
  for (const locale of locales) {
    if (validateLocale(locale, defaultLocale)) {
      hasErrors = true
    }
  }

  if (hasErrors) {
    console.error("❌ Locale key check failed!\n")
    process.exit(1)
  }

  console.log("✅ All locale files have consistent keys!\n")
  process.exit(0)
}

main()
