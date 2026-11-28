import {
  ArrowRight01Icon,
  Notification01Icon,
  Tick02Icon
} from "@hugeicons-pro/core-stroke-rounded"
import { HugeiconsIcon } from "@hugeicons/react-native"
import { cn, useThemeColor } from "heroui-native"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { Linking, Pressable, Switch, Text, TextInput, View } from "react-native"
import {
  KeyboardAwareScrollView,
  KeyboardToolbar
} from "react-native-keyboard-controller"
import Animated, {
  FadeIn,
  FadeOut,
  LinearTransition
} from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { useCSSVariable } from "uniwind"

import {
  getReminderPermission,
  requestReminderPermission
} from "@/lib/daily-reminder"
import type { ReminderPermission } from "@/lib/daily-reminder"
import { haptics } from "@/lib/haptics"
import {
  DAILY_NEW_WORDS_MAX,
  DAILY_NEW_WORDS_MIN,
  JAPANESE_LEVELS
} from "@/lib/onboarding-draft"
import type { JapaneseLevel, OnboardingPlan } from "@/lib/onboarding-draft"

import {
  OnboardingTopBar,
  PrimaryButton,
  StepHeading
} from "../onboarding-chrome"
import { RulerWheel } from "../ruler-wheel"

const NON_DIGITS = /[^0-9]/g
/** The floating top bar: its offset under the status bar plus the 44pt row. */
const TOP_BAR_HEIGHT = 58
const KEYPAD_CLEARANCE = 96
const clampCount = (count: number) =>
  Math.max(DAILY_NEW_WORDS_MIN, Math.min(DAILY_NEW_WORDS_MAX, count))
/** Roughly two new words a minute, never less than a minute. */
const minutesFor = (count: number) => Math.max(1, Math.round(count / 2))

function UseCard({
  title,
  subtitle,
  isOn,
  onToggle
}: {
  title: string
  subtitle: string
  isOn: boolean
  onToggle: () => void
}) {
  const accentForeground = useThemeColor("accent-foreground")
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: isOn }}
      className={cn(
        "flex-1 gap-1 rounded-[18px] bg-surface p-3.5 active:opacity-80",
        isOn ? "border-[1.5px] border-accent" : "border border-hairline"
      )}
      onPress={onToggle}
    >
      <View className="flex-row items-start justify-between">
        <Text className="text-base font-semibold text-foreground">{title}</Text>
        <View
          className={cn(
            "size-[22px] items-center justify-center rounded-full",
            isOn ? "bg-accent" : "border-[1.5px] border-muted/60"
          )}
        >
          {isOn ? (
            <HugeiconsIcon
              color={accentForeground}
              icon={Tick02Icon}
              size={14}
            />
          ) : null}
        </View>
      </View>
      <Text className="text-[13px] text-muted">{subtitle}</Text>
    </Pressable>
  )
}

export function PlanStep({
  initialPlan,
  isReplay = false,
  onBack,
  onSkip,
  onDone
}: {
  initialPlan: OnboardingPlan
  /** The walk-through again from Settings: never asks for permission. */
  isReplay?: boolean
  onBack: () => void
  onSkip?: () => void
  onDone: (plan: OnboardingPlan) => void
}) {
  const { t } = useTranslation()
  const insets = useSafeAreaInsets()
  const accent = useThemeColor("accent")
  const accentForeground = useThemeColor("accent-foreground")
  const divider = String(useCSSVariable("--color-hairline") ?? "gray")
  const [plan, setPlan] = useState(initialPlan)
  const [typed, setTyped] = useState<string | null>(null)
  const [permission, setPermission] =
    useState<ReminderPermission>("undetermined")
  // Notifications are off in system Settings: the switch can't turn on here.
  const isBlocked = permission === "denied"

  // The reminder starts on only when notifications are already allowed.
  useEffect(() => {
    let isCurrent = true
    getReminderPermission()
      .then((current) => {
        if (!isCurrent) return
        setPermission(current)
        if (isReplay || current === "granted") return
        setPlan((plan) => ({ ...plan, remind: false }))
      })
      .catch((error: unknown) => {
        console.warn(
          "[Onboarding] Reading notification permission failed:",
          error
        )
      })
    return () => {
      isCurrent = false
    }
  }, [isReplay])

  const change = (patch: Partial<OnboardingPlan>) =>
    setPlan((current) => ({ ...current, ...patch }))

  const toggle = (key: "useNotes" | "useJapanese") => {
    haptics.tap()
    change({ [key]: !plan[key] })
  }

  // Ask for notification permission the moment the switch goes on, so the
  // system prompt sits next to the switch it belongs to.
  const toggleRemind = async (next: boolean) => {
    haptics.tap()
    if (!next || isReplay) {
      change({ remind: next })
      return
    }
    change({ remind: true })
    const granted = await requestReminderPermission()
    setPermission(granted ? "granted" : "denied")
    if (!granted) {
      haptics.error()
      change({ remind: false })
    }
  }

  // Denied shows only the Settings line below. Allowed always has a line, so
  // the card keeps its height when the switch flips.
  const remindSubtitle = (() => {
    if (permission === "undetermined")
      return t("onboarding.flow.plan.remindSub")
    if (permission === "granted") {
      return plan.remind
        ? t("onboarding.flow.plan.remindSubGranted")
        : t("onboarding.flow.plan.remindSubOff")
    }
    return null
  })()

  const typeCount = (text: string) => {
    const digits = text.replace(NON_DIGITS, "").slice(0, 2)
    setTyped(digits)
    const parsed = Number.parseInt(digits, 10)
    if (!Number.isNaN(parsed)) change({ dailyNewWords: clampCount(parsed) })
  }

  // Typing never stores 0, and an emptied field would keep the old value
  // without showing it; on close both read as the minimum.
  const settleTyped = () => {
    const parsed = Number.parseInt(typed ?? "", 10)
    const isBelowMin = Number.isNaN(parsed) || parsed < DAILY_NEW_WORDS_MIN
    if (typed !== null && isBelowMin) {
      change({ dailyNewWords: DAILY_NEW_WORDS_MIN })
    }
    setTyped(null)
  }

  return (
    <View className="flex-1 bg-background">
      {/* A solid band under the top bar, so the title never shows through
          it when the keypad scrolls the page up. */}
      <View
        className="absolute inset-x-0 top-0 z-[5] bg-background"
        style={{ height: insets.top + TOP_BAR_HEIGHT }}
      />
      <OnboardingTopBar onBack={onBack} onSkip={onSkip} progress={4} />
      <KeyboardAwareScrollView
        // Room for the ruler and its labels under the number, above the
        // keypad's toolbar.
        bottomOffset={KEYPAD_CLEARANCE}
        contentContainerStyle={{
          paddingTop: insets.top + 72,
          paddingHorizontal: 24,
          paddingBottom: 24
        }}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
      >
        <StepHeading
          subtitle={t("onboarding.flow.plan.body")}
          title={t("onboarding.flow.plan.title")}
        />

        <Text className="mt-6 mb-2 px-1 text-[13px] font-semibold text-muted">
          {t("onboarding.flow.plan.usesLabel")}
        </Text>
        <View className="flex-row gap-2.5">
          <UseCard
            isOn={plan.useNotes}
            onToggle={() => toggle("useNotes")}
            subtitle={t("onboarding.flow.plan.notesSub")}
            title={t("onboarding.flow.plan.notes")}
          />
          <UseCard
            isOn={plan.useJapanese}
            onToggle={() => toggle("useJapanese")}
            subtitle={t("onboarding.flow.plan.japaneseSub")}
            title={t("onboarding.flow.plan.japanese")}
          />
        </View>

        {plan.useJapanese ? (
          <Animated.View
            entering={FadeIn.duration(220)}
            exiting={FadeOut.duration(160)}
            layout={LinearTransition}
          >
            <Text className="mt-5 mb-2 px-1 text-[13px] font-semibold text-muted">
              {t("onboarding.flow.plan.levelLabel")}
            </Text>
            <View
              accessibilityLabel={t("onboarding.flow.plan.levelLabel")}
              accessibilityRole="radiogroup"
              className="flex-row gap-1.5"
            >
              {JAPANESE_LEVELS.map((level: JapaneseLevel) => {
                const selected = plan.level === level
                return (
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    className={cn(
                      "h-10 items-center justify-center rounded-xl px-1",
                      // The word label needs more room than N5…N1.
                      level === "beginner" ? "flex-[1.7]" : "flex-1",
                      selected ? "bg-accent-soft" : "bg-surface"
                    )}
                    key={level}
                    onPress={() => {
                      haptics.tap()
                      change({ level })
                    }}
                  >
                    <Text
                      className={cn(
                        "text-[14px] font-semibold",
                        selected
                          ? "text-accent-soft-foreground"
                          : "text-foreground"
                      )}
                    >
                      {level === "beginner"
                        ? t("onboarding.flow.plan.beginner")
                        : level}
                    </Text>
                  </Pressable>
                )
              })}
            </View>

            <View className="mt-3 gap-1 rounded-[20px] bg-surface px-4 pt-3.5 pb-2">
              <View className="flex-row items-center justify-between">
                <Text className="text-base font-semibold text-foreground">
                  {t("onboarding.flow.plan.newWords")}
                </Text>
                <Text className="text-[13px] text-muted">
                  {t("onboarding.flow.plan.minutes", {
                    count: minutesFor(plan.dailyNewWords)
                  })}
                </Text>
              </View>
              {/* The number alone is centred, on the ruler's needle; the unit
                  hangs off its right edge. */}
              <View className="items-center">
                <View>
                  <TextInput
                    accessibilityHint={t("onboarding.flow.plan.countHint", {
                      min: DAILY_NEW_WORDS_MIN,
                      max: DAILY_NEW_WORDS_MAX
                    })}
                    accessibilityLabel={t("onboarding.flow.plan.newWords")}
                    className="min-w-[72px] text-center text-[44px] font-bold text-foreground"
                    keyboardType="number-pad"
                    maxLength={2}
                    onBlur={settleTyped}
                    onChangeText={typeCount}
                    selectTextOnFocus
                    style={{ fontVariant: ["tabular-nums"] }}
                    value={typed ?? String(plan.dailyNewWords)}
                  />
                  <Text className="absolute bottom-3 left-full ml-1 text-base text-muted">
                    {t("onboarding.flow.plan.unit")}
                  </Text>
                </View>
              </View>
              <RulerWheel
                accessibilityLabel={t("onboarding.flow.plan.newWords")}
                max={DAILY_NEW_WORDS_MAX}
                min={DAILY_NEW_WORDS_MIN}
                onChange={(dailyNewWords) => {
                  setTyped(null)
                  change({ dailyNewWords })
                }}
                value={plan.dailyNewWords}
              />
            </View>
          </Animated.View>
        ) : null}

        <Animated.View
          className="mt-5 flex-row items-center gap-3 rounded-[20px] bg-surface px-4 py-3"
          layout={LinearTransition}
        >
          <View className="size-[30px] items-center justify-center rounded-[9px] bg-accent/15">
            <HugeiconsIcon color={accent} icon={Notification01Icon} size={17} />
          </View>
          <View className="flex-1">
            <Text className="text-base text-foreground">
              {t("onboarding.flow.plan.remind")}
            </Text>
            {remindSubtitle ? (
              <Text className="text-xs text-muted">{remindSubtitle}</Text>
            ) : null}
          </View>
          <Switch
            accessibilityLabel={t("onboarding.flow.plan.remind")}
            ios_backgroundColor={divider}
            onValueChange={(next) => {
              toggleRemind(next).catch((error: unknown) => {
                console.warn("[Onboarding] Reminder permission failed:", error)
                change({ remind: false })
              })
            }}
            trackColor={{ false: divider, true: accent }}
            value={plan.remind}
          />
        </Animated.View>
        {isBlocked ? (
          <Animated.View
            className="mt-2 flex-row flex-wrap items-center gap-x-1 px-1"
            entering={FadeIn.duration(180)}
          >
            <Text className="text-[13px] text-muted">
              {t("onboarding.flow.plan.remindBlocked")}
            </Text>
            <Pressable
              accessibilityRole="link"
              hitSlop={8}
              onPress={() => {
                Linking.openSettings().catch((error: unknown) => {
                  console.warn("[Onboarding] Opening Settings failed:", error)
                })
              }}
            >
              <Text className="text-[13px] font-semibold text-accent">
                {t("onboarding.flow.plan.openSettings")}
              </Text>
            </Pressable>
          </Animated.View>
        ) : null}
      </KeyboardAwareScrollView>
      <KeyboardToolbar>
        <KeyboardToolbar.Done text={t("common.done")} />
      </KeyboardToolbar>

      {/* Stays at the bottom: the keyboard covers it rather than pushing it
          up over the number being typed. */}
      <View className="px-6 pt-2" style={{ paddingBottom: insets.bottom + 12 }}>
        <PrimaryButton
          isDisabled={!(plan.useNotes || plan.useJapanese)}
          label={t("onboarding.flow.plan.done")}
          onPress={() => onDone(plan)}
          trailing={
            <HugeiconsIcon
              color={accentForeground}
              icon={ArrowRight01Icon}
              size={18}
            />
          }
        />
      </View>
    </View>
  )
}
