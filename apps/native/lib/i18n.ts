import type { SupportedLanguage } from "@folionote/locales"
import { getI18nConfig, supportedLanguages } from "@folionote/locales"
import * as Localization from "expo-localization"
import * as SecureStore from "expo-secure-store"
import i18n from "i18next"
import { initReactI18next } from "react-i18next"

function getDeviceLanguage(): SupportedLanguage {
  const locales = Localization.getLocales()
  const deviceLocale = locales[0]?.languageTag

  if (!deviceLocale) {
    return "en-US"
  }

  const normalizedLocale = deviceLocale.toLowerCase()

  if (normalizedLocale.startsWith("zh")) {
    return "zh-CN"
  }
  if (normalizedLocale.startsWith("en")) {
    return "en-US"
  }

  for (const lang of supportedLanguages) {
    if (normalizedLocale.startsWith(lang.toLowerCase().split("-")[0])) {
      return lang
    }
  }

  return "en-US"
}

const deviceLanguage = getDeviceLanguage()
const config = getI18nConfig(deviceLanguage)

i18n.use(initReactI18next).init(config)

/** The reader's own pick (onboarding cover or Settings), kept across launches and sign-outs. */
const LANGUAGE_KEY = "folio_language"

const isSupported = (value: string | null): value is SupportedLanguage =>
  value !== null && (supportedLanguages as readonly string[]).includes(value)

async function restoreLanguage() {
  const saved = await SecureStore.getItemAsync(LANGUAGE_KEY)
  if (isSupported(saved) && saved !== i18n.language) {
    await i18n.changeLanguage(saved)
  }
  // Listen only after restoring, so the device default never overwrites a pick.
  i18n.on("languageChanged", (language) => {
    SecureStore.setItemAsync(LANGUAGE_KEY, language).catch((error: unknown) => {
      console.warn("[i18n] Saving the language failed:", error)
    })
  })
}

restoreLanguage().catch((error: unknown) => {
  console.warn("[i18n] Restoring the language failed:", error)
})

export { i18n }
