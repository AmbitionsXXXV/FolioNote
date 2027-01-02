import { formatCueTime } from "@folionote/utils/subtitles"
import { LinkSquare02Icon } from "@hugeicons-pro/core-stroke-rounded"
import { HugeiconsIcon } from "@hugeicons/react-native"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Stack, useLocalSearchParams, useRouter } from "expo-router"
import { Button, cn, Skeleton, useThemeColor } from "heroui-native"
import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  Alert,
  FlatList,
  Linking,
  Text,
  useWindowDimensions,
  View
} from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { JapaneseRuby } from "@/components/japanese/japanese-ruby"
import { usePassageMeta } from "@/hooks/use-passage-meta"
import type { client } from "@/utils/orpc"
import { orpc } from "@/utils/orpc"

type PassageLine = Awaited<
  ReturnType<typeof client.passages.get>
>["passage"]["lines"][number]

const LINE_FONT_SIZE = 20
/** The header button on each side, with its margin and a gap to the title. */
const HEADER_SIDE_WIDTH = 76

function LineText({
  line,
  showFurigana,
  notebookWords
}: {
  line: PassageLine
  showFurigana: boolean
  notebookWords: ReadonlySet<string>
}) {
  const words = (line.words ?? [{ text: line.text }]).map((word, index) => ({
    ...word,
    key: `${index}-${word.text}`,
    isSaved: notebookWords.has(word.baseForm ?? word.text)
  }))
  if (!(showFurigana && line.words)) {
    return (
      <Text className="text-xl leading-8 text-foreground">
        {words.map((word) => (
          <Text
            className={
              word.isSaved ? "text-accent-soft-foreground underline" : undefined
            }
            key={word.key}
          >
            {word.text}
          </Text>
        ))}
      </Text>
    )
  }
  return (
    <View
      accessibilityLabel={line.text}
      accessible
      className="flex-row flex-wrap items-end gap-y-1.5"
    >
      {words.map((word) => (
        <JapaneseRuby
          accessible={false}
          className={
            word.isSaved
              ? "border-b-2 border-accent"
              : "border-b-2 border-transparent"
          }
          fontSize={LINE_FONT_SIZE}
          key={word.key}
          readingClassName={
            word.isSaved ? "text-accent-soft-foreground" : undefined
          }
          segments={word.ruby ?? [{ text: word.text }]}
          textClassName={
            word.isSaved ? "text-accent-soft-foreground" : undefined
          }
        />
      ))}
    </View>
  )
}

function HeaderTitle({ title, meta }: { title: string; meta: string }) {
  const { width } = useWindowDimensions()
  return (
    // The native header lets a long title run under its buttons, and moves it
    // off centre when its width changes.
    <View
      className="items-center"
      style={{ width: width - HEADER_SIDE_WIDTH * 2 }}
    >
      <Text
        accessibilityRole="header"
        className="text-base font-semibold text-foreground"
        numberOfLines={1}
      >
        {title}
      </Text>
      <Text className="text-xs text-muted tabular-nums" numberOfLines={1}>
        {meta}
      </Text>
    </View>
  )
}

/** One saved line, dialogue or whole piece, readable without the video. */
export default function SavedPassageScreen() {
  const { t } = useTranslation()
  const router = useRouter()
  const queryClient = useQueryClient()
  const insets = useSafeAreaInsets()
  const passageMeta = usePassageMeta()
  const onAccent = useThemeColor("accent-foreground")
  const { id } = useLocalSearchParams<{ id: string }>()
  const [showFurigana, setShowFurigana] = useState(true)
  const [showTranslation, setShowTranslation] = useState(true)
  const { data, isPending } = useQuery({
    ...orpc.passages.get.queryOptions({ input: { id: id ?? "" } }),
    retry: false
  })
  const remove = useMutation(
    orpc.passages.remove.mutationOptions({
      onSuccess: () => {
        router.back()
        void queryClient.invalidateQueries({ queryKey: orpc.passages.key() })
      },
      onError: () => {
        Alert.alert(t("common.error"), t("japanese.saved.removeFailed"))
      }
    })
  )
  const notebookWords = useMemo(
    () => new Set(data?.notebookWords),
    [data?.notebookWords]
  )

  if (isPending) {
    return (
      <View
        className="flex-1 gap-5 bg-background px-5"
        style={{ paddingTop: 24 }}
      >
        <Skeleton className="h-6 w-5/6 rounded-md" />
        <Skeleton className="h-6 w-2/3 rounded-md" />
        <Skeleton className="h-6 w-3/4 rounded-md" />
      </View>
    )
  }
  if (!data) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <Text className="text-[15px] text-muted">
          {t("japanese.saved.notFound")}
        </Text>
      </View>
    )
  }

  const { passage } = data
  const isWhole = passage.kind === "whole"
  const hasFurigana = passage.lines.some((line) => line.words)
  const hasTranslation = passage.lines.some((line) => line.translation)
  const confirmRemove = () => {
    Alert.alert(
      t("japanese.saved.removeTitle"),
      t("japanese.saved.removeDescription"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("japanese.saved.remove"),
          style: "destructive",
          onPress: () => remove.mutate({ id: passage.id })
        }
      ]
    )
  }

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen
        options={{
          headerTitle: () => (
            <HeaderTitle
              meta={passageMeta(passage)}
              title={passage.sourceTitle}
            />
          )
        }}
      />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Menu
          accessibilityLabel={t("japanese.saved.display")}
          icon="slider.horizontal.3"
        >
          <Stack.Toolbar.MenuAction
            hidden={!hasFurigana}
            isOn={showFurigana}
            onPress={() => setShowFurigana(!showFurigana)}
          >
            {t("japanese.saved.furigana")}
          </Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction
            hidden={!hasTranslation}
            isOn={showTranslation}
            onPress={() => setShowTranslation(!showTranslation)}
          >
            {t("japanese.saved.translation")}
          </Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction
            destructive
            icon="trash"
            onPress={confirmRemove}
          >
            {t("japanese.saved.remove")}
          </Stack.Toolbar.MenuAction>
        </Stack.Toolbar.Menu>
      </Stack.Toolbar>

      <FlatList
        className="flex-1"
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 12
        }}
        contentInsetAdjustmentBehavior="automatic"
        data={passage.lines}
        keyExtractor={(line) => String(line.startMs)}
        renderItem={({ item: line }) => (
          <View className="flex-row py-3">
            {isWhole ? (
              <Text className="w-14 pt-0.5 text-[13px] text-muted tabular-nums">
                {formatCueTime(line.startMs)}
              </Text>
            ) : null}
            <View className={cn("flex-1", isWhole ? "" : "pr-2")}>
              {line.speaker ? (
                <Text className="text-[15px] font-semibold text-foreground">
                  {line.speaker}
                </Text>
              ) : null}
              <LineText
                line={line}
                notebookWords={notebookWords}
                showFurigana={showFurigana}
              />
              {showTranslation && line.translation ? (
                <Text className="mt-1 text-[15px] leading-[22px] text-muted">
                  {line.translation}
                </Text>
              ) : null}
            </View>
          </View>
        )}
      />

      <View
        className="bg-background px-4 pt-3"
        style={{ paddingBottom: Math.max(insets.bottom, 16) }}
      >
        <Button
          className="rounded-full"
          onPress={() => {
            // Safari, not an in-app page: that is where the site is signed in.
            void Linking.openURL(passage.sourceUrl)
          }}
          size="lg"
        >
          <HugeiconsIcon color={onAccent} icon={LinkSquare02Icon} size={18} />
          <Button.Label>{t("japanese.saved.openSource")}</Button.Label>
        </Button>
      </View>
    </View>
  )
}
