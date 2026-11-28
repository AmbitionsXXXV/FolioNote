import { useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"

import { useDataServiceContext } from "@/contexts/data-service-context"
import { authClient } from "@/lib/auth-client"
import { DEFAULT_REMINDER_TIME, loadReminderTime } from "@/lib/daily-reminder"
import {
  clearOnboardingDraft,
  DEMO_WORD,
  isDraftSettled,
  loadOnboardingDraft,
  saveOnboardingDraft,
  wantedParts
} from "@/lib/onboarding-draft"
import type { OnboardingDraft } from "@/lib/onboarding-draft"
import { markOnboardingLanding } from "@/lib/onboarding-landing"
import { getDeviceTimeZone } from "@/lib/study-day"
import { client, queryClient } from "@/utils/orpc"

type MeaningLanguage = "zh" | "en" | "ja"

const meaningLanguageFor = (language: string): MeaningLanguage => {
  if (language.startsWith("ja")) return "ja"
  if (language.startsWith("en")) return "en"
  return "zh"
}

/**
 * Writes what the reader did during onboarding once there is somewhere to
 * write it. Each part is marked applied as soon as it lands, so a failure
 * (offline, server error) is simply retried on the next launch or sign-in.
 */
const TITLE_MAX_LENGTH = 60

/**
 * The onboarding note as a normal note: the first line as its title and the
 * whole text as its body (editor JSON plus plain text), so lists show a
 * preview instead of "空白笔记".
 */
const noteEntry = (text: string) => {
  const firstLine = text.split("\n")[0]?.trim() ?? text
  const title =
    firstLine.length > TITLE_MAX_LENGTH
      ? `${firstLine.slice(0, TITLE_MAX_LENGTH)}…`
      : firstLine
  const paragraphs = text
    .split("\n")
    .map((line) =>
      line
        ? { type: "paragraph", content: [{ type: "text", text: line }] }
        : { type: "paragraph" }
    )
  return {
    title,
    contentText: text,
    contentJson: JSON.stringify({ type: "doc", content: paragraphs }),
    isInbox: true
  }
}

export function OnboardingDraftApplier() {
  const { i18n } = useTranslation()
  const { dataService } = useDataServiceContext()
  const { data: session } = authClient.useSession()
  const isAuthenticated = !!session?.user
  const running = useRef(false)
  // The data service is rebuilt on every provider render; once nothing is
  // pending for this sign-in state, skip re-reading the draft.
  const settledFor = useRef<boolean | null>(null)

  useEffect(() => {
    if (!dataService || running.current) return
    if (settledFor.current === isAuthenticated) return
    running.current = true

    const apply = async () => {
      const draft = await loadOnboardingDraft()
      if (!draft?.outcome) {
        settledFor.current = isAuthenticated
        return
      }
      const wanted = wantedParts(draft)
      const next: OnboardingDraft = { ...draft, applied: { ...draft.applied } }
      const timeZone = getDeviceTimeZone()

      // A new account has no time zone yet, so its first activities would
      // land on the UTC day. Tell the server ours before writing anything.
      if (isAuthenticated) {
        await client.streak.updateSettings({ timeZone })
      }

      if (wanted.note && !next.applied.note && draft.note) {
        await dataService.entries.create(noteEntry(draft.note))
        next.applied.note = true
        await saveOnboardingDraft(next)
      }

      if (wanted.word && !next.applied.word && isAuthenticated) {
        await client.japanese.notebook.save({
          headword: DEMO_WORD.headword,
          reading: DEMO_WORD.reading,
          baseForm: DEMO_WORD.headword,
          meaningLanguage: meaningLanguageFor(i18n.language),
          context: { sentence: DEMO_WORD.sentence }
        })
        next.applied.word = true
        await saveOnboardingDraft(next)
      }

      if (wanted.plan && !next.applied.plan && isAuthenticated && draft.plan) {
        const { plan } = draft
        const remindAt = plan.remind
          ? ((await loadReminderTime()) ?? DEFAULT_REMINDER_TIME)
          : null
        await client.streak.updateSettings({
          ...(plan.useJapanese ? { languages: ["ja" as const] } : {}),
          remindAt,
          timeZone
        })
        if (plan.useJapanese) {
          await client.japanese.study.updatePlan({
            dailyNewWords: plan.dailyNewWords,
            deck: {
              kind: "level",
              level: plan.level === "beginner" ? "N5" : plan.level
            }
          })
        }
        next.applied.plan = true
        await saveOnboardingDraft(next)
      }

      if (wanted.stamp && !next.applied.stamp && isAuthenticated) {
        await client.streak.stampOnboarding({
          stampedAt: new Date(draft.stampedAt ?? Date.now()),
          timeZone
        })
        next.applied.stamp = true
        await saveOnboardingDraft(next)
      }

      const parts = ["note", "word", "plan", "stamp"] as const
      const landedNow = parts.some(
        (part) => next.applied[part] && !draft.applied[part]
      )
      if (landedNow) markOnboardingLanding()

      if (isDraftSettled(next)) {
        await clearOnboardingDraft()
        settledFor.current = isAuthenticated
      } else if (!isAuthenticated) {
        // Local mode: the rest waits for an account.
        settledFor.current = false
      }
      await queryClient.invalidateQueries()
    }

    apply()
      .catch((error: unknown) => {
        // Kept on the device; the next launch or sign-in tries again.
        console.warn("[Onboarding] Saving the first page failed:", error)
      })
      .finally(() => {
        running.current = false
      })
  }, [dataService, isAuthenticated, i18n.language])

  return null
}
