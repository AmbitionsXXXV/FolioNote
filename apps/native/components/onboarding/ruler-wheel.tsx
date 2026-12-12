import { cn } from "heroui-native"
import { Fragment, useEffect, useRef, useState } from "react"
import { View } from "react-native"
import type { LayoutChangeEvent } from "react-native"
import Animated, {
  interpolate,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue
} from "react-native-reanimated"
import type { SharedValue } from "react-native-reanimated"
import { scheduleOnRN } from "react-native-worklets"

import { haptics } from "@/lib/haptics"

/** Distance between two ticks; one tick is one word. */
const TICK_SPACING = 12
const MAJOR_EVERY = 5
const LABEL_WIDTH = 28
/** Edge fade for ticks: strips this wide, from nearly solid at the edge. */
const FADE_STEP = 6
const FADE_STEPS = [1, 0.9, 0.72, 0.5, 0.3, 0.12] as const
/** Ticks end here; the strips stop above the labels. */
const TICK_AREA_HEIGHT = 26
/** Labels fade as a whole over this distance from either edge. */
const LABEL_FADE_ZONE = 40

/**
 * A ruler number that fades as a whole near the edges, so it is never cut
 * in half by the fade strips.
 */
function RulerLabel({
  tick,
  selected,
  centreX,
  scrollX,
  width
}: {
  tick: number
  selected: boolean
  /** The label's centre in content coordinates. */
  centreX: number
  scrollX: SharedValue<number>
  width: number
}) {
  const fadeStyle = useAnimatedStyle(() => {
    const onScreen = centreX - scrollX.value
    const fromEdge = Math.min(onScreen, width - onScreen)
    return {
      opacity: interpolate(
        fromEdge,
        [LABEL_WIDTH / 2, LABEL_WIDTH / 2 + LABEL_FADE_ZONE],
        [0, 1],
        "clamp"
      )
    }
  })
  return (
    <Animated.Text
      className={cn(
        "absolute top-6 text-center text-[11px]",
        selected ? "font-semibold text-foreground" : "text-muted"
      )}
      style={[
        {
          fontVariant: ["tabular-nums"],
          width: LABEL_WIDTH,
          left: (TICK_SPACING - LABEL_WIDTH) / 2
        },
        fadeStyle
      ]}
    >
      {tick}
    </Animated.Text>
  )
}

/**
 * A horizontal ruler you drag like a dial: the value under the centre line
 * is selected, each tick passed gives a 轻点. Snaps to whole values.
 */
export function RulerWheel({
  min,
  max,
  value,
  onChange,
  accessibilityLabel
}: {
  min: number
  max: number
  value: number
  onChange: (value: number) => void
  accessibilityLabel: string
}) {
  const scrollRef = useAnimatedRef<Animated.ScrollView>()
  const scrollX = useSharedValue((value - min) * TICK_SPACING)
  const [width, setWidth] = useState(0)
  const dragging = useRef(false)
  const lastValue = useRef(value)
  const ticks = Array.from({ length: max - min + 1 }, (_, i) => min + i)

  const offsetOf = (target: number) => (target - min) * TICK_SPACING

  // Follow outside changes (typed number) without echoing them back.
  useEffect(() => {
    if (dragging.current || width === 0) return
    lastValue.current = value
    scrollRef.current?.scrollTo({
      x: (value - min) * TICK_SPACING,
      animated: true
    })
  }, [min, value, width])

  const handleTick = (raw: number) => {
    if (!dragging.current) return
    const next = Math.max(min, Math.min(max, raw))
    if (next === lastValue.current) return
    lastValue.current = next
    haptics.tap()
    onChange(next)
  }

  const handleScroll = useAnimatedScrollHandler((event) => {
    scrollX.value = event.contentOffset.x
  })

  useAnimatedReaction(
    () => Math.round(scrollX.value / TICK_SPACING) + min,
    (raw, previous) => {
      if (raw !== previous) scheduleOnRN(handleTick, raw)
    }
  )

  const handleLayout = (event: LayoutChangeEvent) => {
    setWidth(event.nativeEvent.layout.width)
  }

  const step = (delta: number) => {
    const next = Math.max(min, Math.min(max, value + delta))
    if (next === value) return
    haptics.tap()
    onChange(next)
  }

  // Each tick sits in the middle of its TICK_SPACING slot, so padding by half
  // the width minus half a slot puts tick `min` under the centre line at
  // offset 0 and tick `max` there at the far end.
  const sidePadding = Math.max(0, width / 2 - TICK_SPACING / 2)
  const centre = width / 2

  return (
    <View
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="adjustable"
      accessibilityValue={{ min, max, now: value }}
      accessible
      className="h-12 justify-start pt-1"
      onAccessibilityAction={(event) => {
        step(event.nativeEvent.actionName === "increment" ? 1 : -1)
      }}
      onLayout={handleLayout}
    >
      {width > 0 ? (
        <Animated.ScrollView
          contentContainerStyle={{ paddingHorizontal: sidePadding }}
          contentOffset={{ x: offsetOf(value), y: 0 }}
          decelerationRate="fast"
          horizontal
          onMomentumScrollEnd={() => {
            dragging.current = false
          }}
          onScroll={handleScroll}
          onScrollBeginDrag={() => {
            dragging.current = true
          }}
          onScrollEndDrag={(event) => {
            // No momentum: the drag itself ends the gesture.
            if (event.nativeEvent.velocity?.x === 0) dragging.current = false
          }}
          ref={scrollRef}
          scrollEventThrottle={16}
          showsHorizontalScrollIndicator={false}
          snapToInterval={TICK_SPACING}
        >
          {ticks.map((tick) => {
            const major = tick % MAJOR_EVERY === 0
            return (
              <View
                className="items-center"
                key={tick}
                style={{ width: TICK_SPACING }}
              >
                <View
                  className={cn(
                    "w-[1.5px] rounded-full",
                    major ? "h-5 bg-muted/60" : "h-2.5 bg-muted/35"
                  )}
                />
                {major ? (
                  <RulerLabel
                    centreX={sidePadding + offsetOf(tick) + TICK_SPACING / 2}
                    scrollX={scrollX}
                    selected={tick === value}
                    tick={tick}
                    width={width}
                  />
                ) : null}
              </View>
            )
          })}
        </Animated.ScrollView>
      ) : null}
      {/* Ticks fade out at both ends: a few strips of the card colour, more
          opaque towards the edge. Labels fade on their own below them. */}
      {FADE_STEPS.map((opacity, index) => (
        <Fragment key={opacity}>
          <View
            className="absolute top-0 bg-surface"
            pointerEvents="none"
            style={{
              left: index * FADE_STEP,
              width: FADE_STEP,
              height: TICK_AREA_HEIGHT,
              opacity
            }}
          />
          <View
            className="absolute top-0 bg-surface"
            pointerEvents="none"
            style={{
              right: index * FADE_STEP,
              width: FADE_STEP,
              height: TICK_AREA_HEIGHT,
              opacity
            }}
          />
        </Fragment>
      ))}
      <View
        className="absolute top-0 h-8 w-[3px] rounded-full bg-accent"
        pointerEvents="none"
        style={{ left: centre - 1.5 }}
      />
    </View>
  )
}
