import { StorageKey } from "@folionote/constants"
import * as SecureStore from "expo-secure-store"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { View } from "react-native"
import Animated, {
  Easing,
  FadeIn,
  SlideInLeft,
  SlideInRight,
  useReducedMotion
} from "react-native-reanimated"

import { useLocalMode } from "@/contexts/local-mode-context"
import {
  DEFAULT_REMINDER_TIME,
  scheduleDailyReminder
} from "@/lib/daily-reminder"
import {
  DEFAULT_DAILY_NEW_WORDS,
  saveOnboardingDraft
} from "@/lib/onboarding-draft"
import type { OnboardingOutcome, OnboardingPlan } from "@/lib/onboarding-draft"
import {
  DEFAULT_STAMP_GLYPH,
  useSaveStampGlyph,
  useStampGlyph
} from "@/lib/stamp-glyph"
import type { StampGlyph } from "@/lib/stamp-glyph"

import { OnboardingTopBar } from "./onboarding-chrome"
import { CaptureStep } from "./steps/capture-step"
import { CoverStep } from "./steps/cover-step"
import { FlipStep } from "./steps/flip-step"
import { ListenStep } from "./steps/listen-step"
import { PlanStep } from "./steps/plan-step"
import { SignUpStep } from "./steps/sign-up-step"
import { StampStep } from "./steps/stamp-step"

type Step =
  | "cover"
  | "capture"
  | "flip"
  | "listen"
  | "plan"
  | "stamp"
  | "signUp"

const STEP_SLIDE_MS = 260

/**
 * Steps under the shared top bar. The bar stays put while the page slides,
 * so back is under the finger right after a step change: inside the page it
 * slid in with it, and a tap during the slide met no button.
 */
const TOP_BAR_STEPS: Partial<
  Record<Step, { progress: number; canSkip: boolean }>
> = {
  capture: { progress: 1, canSkip: true },
  flip: { progress: 2, canSkip: true },
  listen: { progress: 3, canSkip: true },
  plan: { progress: 4, canSkip: true },
  stamp: { progress: 5, canSkip: false }
}

const DEFAULT_PLAN: OnboardingPlan = {
  useNotes: true,
  useJapanese: true,
  level: "N5",
  dailyNewWords: DEFAULT_DAILY_NEW_WORDS,
  remind: true
}

/**
 * First-run onboarding: try the app first (write a note, flip a card, hear a
 * line, set a pace, stamp day one), sign up last.
 *
 * `first-run` really saves what was done once the reader signs up, signs in
 * or picks local mode. `replay` (Settings › 再看一遍引导) is a walk-through:
 * nothing is written, and it ends after the stamp.
 */
export function OnboardingFlow({
  mode,
  onSignIn,
  onClose
}: {
  mode: "first-run" | "replay"
  /** First run: go to the sign-in screen. */
  onSignIn?: () => void
  /** Replay: leave the walk-through. */
  onClose?: () => void
}) {
  const { t } = useTranslation()
  const reduceMotion = useReducedMotion()
  const { enableLocalMode } = useLocalMode()
  const savedGlyph = useStampGlyph()
  const saveGlyph = useSaveStampGlyph()
  const [step, setStep] = useState<Step>("cover")
  const [direction, setDirection] = useState<1 | -1>(1)
  // Pages visited, so back returns where the reader came from (after skip too).
  const [history, setHistory] = useState<Step[]>([])
  const [note, setNote] = useState<string | null>(null)
  const [wordSaved, setWordSaved] = useState(false)
  const [plan, setPlan] = useState<OnboardingPlan | null>(null)
  const [glyph, setGlyph] = useState<StampGlyph | null>(null)
  // Only a page that was really stamped shows a seal on the receipt, and
  // only then does day one count as a check-in after sign-up.
  const [stampedAt, setStampedAt] = useState<string | null>(null)
  const isReplay = mode === "replay"
  const stampGlyph = glyph ?? savedGlyph ?? DEFAULT_STAMP_GLYPH

  const go = (next: Step) => {
    setDirection(1)
    setHistory((visited) => [...visited, step])
    setStep(next)
  }
  const back = () => {
    const previous = history.at(-1)
    if (!previous) return
    setDirection(-1)
    setHistory((visited) => visited.slice(0, -1))
    setStep(previous)
  }
  const skip = () => {
    if (isReplay) {
      onClose?.()
      return
    }
    go("signUp")
  }

  const markSeen = () =>
    SecureStore.setItemAsync(StorageKey.HAS_SEEN_ONBOARDING, "true")

  const persist = async (outcome: OnboardingOutcome) => {
    await saveOnboardingDraft({
      note,
      wordSaved,
      plan,
      stampedAt,
      outcome,
      applied: { note: false, word: false, plan: false, stamp: false }
    })
    await markSeen()
  }

  const finish = async (outcome: OnboardingOutcome) => {
    await persist(outcome)
    if (outcome === "local") await enableLocalMode()
  }

  const goSignIn = async () => {
    // If they sign in from here, the note and the word still get saved.
    if (note || wordSaved) {
      await persist("sign-in")
    } else {
      await markSeen()
    }
    onSignIn?.()
  }

  const finishPlan = async (chosen: OnboardingPlan) => {
    let final = chosen
    if (chosen.remind && !isReplay) {
      const granted = await scheduleDailyReminder(DEFAULT_REMINDER_TIME, {
        title: t("reminder.title"),
        body: t("reminder.body")
      }).catch((error: unknown) => {
        console.warn("[Onboarding] Scheduling the reminder failed:", error)
        return false
      })
      if (!granted) final = { ...chosen, remind: false }
    }
    setPlan(final)
    go("stamp")
  }

  const changeGlyph = (next: StampGlyph) => {
    setGlyph(next)
    saveGlyph(next).catch(() => {
      // Only a device preference; the stamp still shows the pick.
    })
  }

  const entering = (() => {
    if (reduceMotion) return FadeIn.duration(220)
    // A timed slide, not a spring: a spring's long settling tail kept the
    // new step from taking its first tap.
    return (direction === 1 ? SlideInRight : SlideInLeft)
      .duration(STEP_SLIDE_MS)
      .easing(Easing.out(Easing.cubic))
  })()
  const skipAction = isReplay ? onClose : skip
  const topBar = TOP_BAR_STEPS[step]

  const renderStep = () => {
    switch (step) {
      case "cover":
        return (
          <CoverStep
            onClose={isReplay ? onClose : undefined}
            onHaveAccount={isReplay ? undefined : goSignIn}
            onStart={() => go("capture")}
          />
        )
      case "capture":
        return (
          <CaptureStep
            initialNote={note}
            onCaptured={setNote}
            onNext={() => go("flip")}
          />
        )
      case "flip":
        return <FlipStep onNext={() => go("listen")} />
      case "listen":
        return (
          <ListenStep
            initialSaved={wordSaved}
            onNext={() => go("plan")}
            onSaved={() => setWordSaved(true)}
          />
        )
      case "plan":
        return (
          <PlanStep
            initialPlan={plan ?? DEFAULT_PLAN}
            isReplay={isReplay}
            onDone={finishPlan}
          />
        )
      case "stamp":
        return (
          <StampStep
            glyph={stampGlyph}
            nextLabel={
              isReplay ? t("common.done") : t("onboarding.flow.stamp.next")
            }
            onGlyphChange={changeGlyph}
            onNext={() => {
              setStampedAt((at) => at ?? new Date().toISOString())
              if (isReplay) onClose?.()
              else go("signUp")
            }}
          />
        )
      case "signUp":
        return (
          <SignUpStep
            glyph={stampGlyph}
            note={note}
            onBack={back}
            onFinish={finish}
            onSignIn={goSignIn}
            plan={plan}
            stamped={stampedAt !== null}
            wordSaved={wordSaved}
          />
        )
      default:
        return null
    }
  }

  return (
    <View className="flex-1 bg-background">
      <Animated.View className="flex-1" entering={entering} key={step}>
        {renderStep()}
      </Animated.View>
      {topBar ? (
        <OnboardingTopBar
          onBack={back}
          onSkip={topBar.canSkip ? skipAction : undefined}
          progress={topBar.progress}
        />
      ) : null}
    </View>
  )
}
