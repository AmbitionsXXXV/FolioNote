import { ArrowRight01Icon } from "@hugeicons-pro/core-stroke-rounded"
import { HugeiconsIcon } from "@hugeicons/react-native"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { useRouter } from "expo-router"
import {
  Button,
  cn,
  PressableFeedback,
  Skeleton,
  useThemeColor
} from "heroui-native"
import type { ReactNode } from "react"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { FlatList, Text, View } from "react-native"

import { usePassageMeta } from "@/hooks/use-passage-meta"
import { orpc } from "@/utils/orpc"

const TABS = ["whole", "dialogue", "line", "word"] as const
type SavedTab = (typeof TABS)[number]
type PassageKind = Exclude<SavedTab, "word">

const PAGE_SIZE = 50

interface SavedRows {
  rows: SavedRow[]
  isPending: boolean
  isError: boolean
  onEndReached: () => void
  onRefresh: () => Promise<unknown>
}

interface SavedRow {
  key: string
  content: ReactNode
  onPress?: () => void
}

/** Rows of one card; the list only keeps those near the screen mounted. */
function SavedList({
  header,
  rows,
  isPending,
  isError,
  onEndReached,
  onRefresh
}: SavedRows & { header: ReactNode }) {
  const { t } = useTranslation()
  const mutedColor = useThemeColor("muted")
  // Only a pull shows the spinner: it opens a gap above the list, which would
  // make the title jump whenever a tab refetches on its own.
  const [isPulled, setIsPulled] = useState(false)
  const refreshPulled = async () => {
    setIsPulled(true)
    await onRefresh()
    setIsPulled(false)
  }

  const empty = isPending ? (
    <Skeleton className="h-60 rounded-3xl" />
  ) : (
    <View className="items-center gap-4 py-16">
      <Text className="text-[15px] text-muted">
        {t(isError ? "japanese.saved.loadFailed" : "japanese.saved.empty")}
      </Text>
      {isError ? (
        <Button onPress={onRefresh} variant="secondary">
          <Button.Label>{t("japanese.reading.retry")}</Button.Label>
        </Button>
      ) : null}
    </View>
  )

  return (
    <FlatList
      className="flex-1 bg-background"
      contentContainerStyle={{ padding: 16 }}
      contentInsetAdjustmentBehavior="automatic"
      data={rows}
      ListEmptyComponent={empty}
      ListHeaderComponent={<View className="pb-4">{header}</View>}
      onEndReached={onEndReached}
      onRefresh={refreshPulled}
      refreshing={isPulled}
      renderItem={({ item, index }) => {
        const isLast = index === rows.length - 1
        const row = (
          <View
            className={cn(
              "flex-row items-center gap-3 px-4 py-4",
              !isLast && "border-b-[0.5px] border-divider"
            )}
          >
            <View className="flex-1">{item.content}</View>
            {item.onPress ? (
              <HugeiconsIcon
                color={mutedColor}
                icon={ArrowRight01Icon}
                size={16}
              />
            ) : null}
          </View>
        )
        const cardClass = cn(
          "overflow-hidden bg-surface",
          index === 0 && "rounded-t-3xl",
          isLast && "rounded-b-3xl"
        )
        if (!item.onPress) return <View className={cardClass}>{row}</View>
        return (
          <PressableFeedback
            accessibilityRole="button"
            className={cardClass}
            onPress={item.onPress}
          >
            <PressableFeedback.Highlight />
            {row}
          </PressableFeedback>
        )
      }}
    />
  )
}

function usePassageRows(kind: PassageKind | null): SavedRows {
  const router = useRouter()
  const passageMeta = usePassageMeta()
  const query = useInfiniteQuery({
    ...orpc.passages.list.infiniteOptions({
      input: (offset: number) => ({
        kind: kind ?? undefined,
        offset,
        limit: PAGE_SIZE
      }),
      initialPageParam: 0,
      getNextPageParam: (last) => last.nextOffset ?? undefined
    }),
    enabled: kind !== null
  })
  const passages = query.data?.pages.flatMap((page) => page.passages) ?? []

  const rows = passages.map((passage): SavedRow => {
    const isWhole = passage.kind === "whole"
    const hasSpeakers = passage.preview.some((line) => line.speaker)
    const meta = passageMeta(passage)
    return {
      key: passage.id,
      onPress: () =>
        router.push({
          pathname: "/japanese/saved/[id]",
          params: { id: passage.id }
        }),
      content: (
        <View className="gap-2.5">
          {isWhole ? (
            <Text className="text-base text-foreground" numberOfLines={2}>
              {passage.sourceTitle}
            </Text>
          ) : (
            passage.preview.map((line) => (
              <View className="flex-row items-baseline" key={line.startMs}>
                {hasSpeakers ? (
                  <Text
                    className="w-[58px] pr-2 text-[13px] font-semibold text-foreground"
                    numberOfLines={1}
                  >
                    {line.speaker}
                  </Text>
                ) : null}
                <Text className="flex-1 text-base leading-[26px] text-foreground">
                  {line.text}
                </Text>
              </View>
            ))
          )}
          <Text className="text-[13px] text-muted tabular-nums">
            {isWhole ? meta : `${passage.sourceTitle} · ${meta}`}
          </Text>
        </View>
      )
    }
  })

  return {
    isError: query.isError,
    isPending: query.isPending,
    onEndReached: () => {
      if (query.hasNextPage && !query.isFetching) void query.fetchNextPage()
    },
    onRefresh: () => query.refetch(),
    rows
  }
}

function useWordRows(enabled: boolean): SavedRows {
  const router = useRouter()
  const notebook = useQuery({
    ...orpc.japanese.notebook.summary.queryOptions(),
    enabled
  })
  const lexiconId = notebook.data?.id
  const query = useInfiniteQuery({
    ...orpc.japanese.lexicons.get.infiniteOptions({
      input: (cursor: number | undefined) => ({
        id: lexiconId ?? "",
        cursor,
        limit: PAGE_SIZE,
        order: "newest" as const
      }),
      initialPageParam: undefined,
      getNextPageParam: (last) => last.nextCursor ?? undefined
    }),
    enabled: enabled && lexiconId !== undefined
  })
  const entries = query.data?.pages.flatMap((page) => page.entries) ?? []

  const rows = entries.map((entry): SavedRow => {
    const { vocabId } = entry
    return {
      key: String(entry.id),
      onPress: vocabId
        ? () =>
            router.push({
              pathname: "/japanese/word/[id]",
              params: { id: vocabId }
            })
        : undefined,
      content: (
        <View className="gap-1">
          <View className="flex-row flex-wrap items-baseline gap-x-2.5">
            <Text className="text-lg text-foreground">{entry.headword}</Text>
            {entry.reading && entry.reading !== entry.headword ? (
              <Text className="text-[13px] text-muted">{entry.reading}</Text>
            ) : null}
          </View>
          {entry.meanings.length > 0 ? (
            <Text className="text-[15px] text-foreground" numberOfLines={2}>
              {entry.meanings.join("；")}
            </Text>
          ) : null}
          {entry.contextSentence ? (
            <Text className="text-[13px] leading-5 text-muted">
              {entry.contextSentence}
            </Text>
          ) : null}
        </View>
      )
    }
  })

  return {
    isError: notebook.isError || query.isError,
    isPending: notebook.isPending || (Boolean(lexiconId) && query.isPending),
    onEndReached: () => {
      if (query.hasNextPage && !query.isFetching) void query.fetchNextPage()
    },
    onRefresh: async () => {
      await notebook.refetch()
      if (lexiconId) await query.refetch()
    },
    rows
  }
}

/** Everything saved while listening: whole pieces, dialogues, lines and words. */
export default function SavedScreen() {
  const { t } = useTranslation()
  const [picked, setPicked] = useState<SavedTab | null>(null)
  // Until the reader picks a tab, start where the latest save went.
  const latest = useQuery(
    orpc.passages.list.queryOptions({ input: { limit: 1 } })
  )
  const tab = picked ?? latest.data?.passages[0]?.kind ?? "whole"
  const passages = usePassageRows(tab === "word" ? null : tab)
  const words = useWordRows(tab === "word")

  const header = (
    <View
      accessibilityRole="tablist"
      className="flex-row gap-0.5 rounded-full bg-default p-[3px]"
    >
      {TABS.map((option) => {
        const isSelected = option === tab
        return (
          <PressableFeedback
            accessibilityRole="tab"
            accessibilityState={{ selected: isSelected }}
            className={cn(
              "h-[38px] flex-1 items-center justify-center rounded-full",
              isSelected && "bg-surface"
            )}
            key={option}
            onPress={() => setPicked(option)}
          >
            <Text
              className={cn(
                "text-sm font-medium",
                isSelected ? "text-foreground" : "text-muted"
              )}
            >
              {t(`japanese.saved.tabs.${option}`)}
            </Text>
          </PressableFeedback>
        )
      })}
    </View>
  )

  // One list for all tabs: a new one would make the large title jump.
  return <SavedList header={header} {...(tab === "word" ? words : passages)} />
}
