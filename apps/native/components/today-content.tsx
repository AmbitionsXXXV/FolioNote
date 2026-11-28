import { formatDate } from "@folionote/locales"
import {
  CheckmarkCircle02Icon,
  RefreshIcon,
  SparklesIcon
} from "@hugeicons-pro/core-stroke-rounded"
import { useThemeColor } from "heroui-native"
import { useEffect } from "react"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { RefreshControl, ScrollView, Text } from "react-native"
import Animated, {
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withTiming
} from "react-native-reanimated"

import { useIsOnboardingLanding } from "@/lib/onboarding-landing"

import {
  GroupedCard,
  GroupedRow,
  GroupedSection,
  RowSeparator
} from "./grouped-list"

interface TodayContentProps {
  /** Offline / local-mode fallback; the check-in card shows it when signed in. */
  streak: number
  totalDue: number
  newCount: number
  isRefetching: boolean
  onRefresh: () => void
  onStartReview: () => void
  /** The check-in card (hero) and the local-mode banner. */
  header?: ReactNode
  /** Recent entries. */
  footer?: ReactNode
  /** The check-in card is still loading: hold everything below the eyebrow. */
  isHeaderPending?: boolean
}

/**
 * Today: date eyebrow under the large title, the check-in card as the hero,
 * a "to do today" list that links into each task, then recent entries.
 */
const SECTION_LAYOUT = LinearTransition.duration(240)
const REVEAL_MS = 220

export function TodayContent({
  streak,
  totalDue,
  newCount,
  isRefetching,
  onRefresh,
  onStartReview,
  header,
  footer,
  isHeaderPending = false
}: TodayContentProps) {
  const { t, i18n } = useTranslation()
  const accentColor = useThemeColor("accent")
  // Only while the first page lands after sign-up; any other launch shows
  // the final layout without motion (the streak card's placeholder swap
  // would otherwise slide everything on every cold launch).
  const isLanding = useIsOnboardingLanding()
  const sectionLayout = isLanding ? SECTION_LAYOUT : undefined

  // The streak card's height depends on its state, so nothing below the
  // eyebrow shows until it has loaded; then card and sections fade in
  // together in their final places. With cached data it starts visible.
  const revealed = useSharedValue(isHeaderPending ? 0 : 1)
  useEffect(() => {
    if (isHeaderPending) return
    revealed.value = withTiming(1, { duration: REVEAL_MS })
  }, [isHeaderPending, revealed])
  const revealStyle = useAnimatedStyle(() => ({ opacity: revealed.value }))

  const dateString = formatDate(new Date(), {
    locale: i18n.language,
    preset: "full"
  })
  const eyebrow =
    streak > 0
      ? `${dateString} · ${t("review.streakDays", { count: streak })}`
      : dateString
  const isAllDone = totalDue === 0 && newCount === 0

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 16 }}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={
        <RefreshControl
          onRefresh={onRefresh}
          refreshing={isRefetching}
          tintColor={accentColor}
        />
      }
    >
      <Text className="px-1 text-[13px] text-muted">{eyebrow}</Text>

      {isHeaderPending ? null : (
        <Animated.View style={[{ gap: 16 }, revealStyle]}>
          {header}

          {/* Animated so a list that grows after sign-up (the first page's
              word and plan landing) eases the sections below instead of
              jumping. Clipped, so the new row is revealed by the growing
              frame rather than drawn over what follows. */}
          <Animated.View className="overflow-hidden" layout={sectionLayout}>
            <GroupedSection title={t("today.todoTitle")}>
              <GroupedCard>
                {isAllDone ? (
                  <GroupedRow
                    icon={CheckmarkCircle02Icon}
                    label={t("review.allCompleted")}
                  />
                ) : (
                  <>
                    <GroupedRow
                      icon={RefreshIcon}
                      label={t("today.todoDue")}
                      onPress={onStartReview}
                      value={totalDue}
                    />
                    <RowSeparator />
                    <GroupedRow
                      icon={SparklesIcon}
                      label={t("today.todoNew")}
                      onPress={onStartReview}
                      value={newCount}
                    />
                  </>
                )}
              </GroupedCard>
            </GroupedSection>
          </Animated.View>

          {footer ? (
            <Animated.View layout={sectionLayout}>{footer}</Animated.View>
          ) : null}
        </Animated.View>
      )}
    </ScrollView>
  )
}
