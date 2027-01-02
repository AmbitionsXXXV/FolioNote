import { Skeleton } from "@folionote/ui/skeleton"
import { Button } from "@heroui/react"
import { ArrowRight01Icon } from "@hugeicons-pro/core-stroke-rounded"
import { HugeiconsIcon } from "@hugeicons/react"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { Link } from "@tanstack/react-router"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { orpc } from "@/utils/orpc"

import { JapaneseSegmented } from "../japanese-reading-controls"
import { usePassageMeta } from "./use-passage-meta"

export const SAVED_TABS = ["whole", "dialogue", "line", "word"] as const
export type SavedTab = (typeof SAVED_TABS)[number]
type PassageKind = Exclude<SavedTab, "word">

const PAGE_SIZE = 50
const CARD_CLASS =
  "divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface"
const ROW_CLASS = "flex items-center gap-4 px-6 py-5"
const ROW_LINK_CLASS = `${ROW_CLASS} transition-colors hover:bg-surface-secondary/60 focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none focus-visible:ring-inset`

function ListSkeleton() {
  return (
    <div className={CARD_CLASS}>
      {["a", "b", "c"].map((key) => (
        <div className="space-y-2 px-6 py-5" key={key}>
          <Skeleton className="h-5 w-1/2" />
          <Skeleton className="h-4 w-1/4" />
        </div>
      ))}
    </div>
  )
}

function SavedList({
  isEmpty,
  isPending,
  isError,
  hasMore,
  isLoadingMore,
  onLoadMore,
  onRetry,
  children
}: {
  isEmpty: boolean
  isPending: boolean
  isError: boolean
  hasMore: boolean
  isLoadingMore: boolean
  onLoadMore: () => void
  onRetry: () => void
  children: ReactNode
}) {
  const { t } = useTranslation()
  if (isPending) return <ListSkeleton />
  if (isError || isEmpty) {
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <p className="text-sm text-muted-foreground">
          {t(isError ? "japanese.saved.loadFailed" : "japanese.saved.empty")}
        </p>
        {isError ? (
          <Button onPress={onRetry} variant="secondary">
            {t("japanese.reading.retry")}
          </Button>
        ) : null}
      </div>
    )
  }
  return (
    <>
      <ul className={CARD_CLASS}>{children}</ul>
      {hasMore ? (
        <Button
          className="mt-4 self-center"
          isDisabled={isLoadingMore}
          onPress={onLoadMore}
          variant="secondary"
        >
          {t("japanese.library.list.loadMore")}
        </Button>
      ) : null}
    </>
  )
}

function PassageList({ kind }: { kind: PassageKind }) {
  const passageMeta = usePassageMeta()
  const query = useInfiniteQuery(
    orpc.passages.list.infiniteOptions({
      input: (offset: number) => ({ kind, offset, limit: PAGE_SIZE }),
      initialPageParam: 0,
      getNextPageParam: (last) => last.nextOffset ?? undefined,
      meta: { silentError: true }
    })
  )
  const passages = query.data?.pages.flatMap((page) => page.passages) ?? []
  return (
    <SavedList
      hasMore={query.hasNextPage}
      isEmpty={passages.length === 0}
      isError={query.isError}
      isLoadingMore={query.isFetchingNextPage}
      isPending={query.isPending}
      onLoadMore={() => {
        void query.fetchNextPage()
      }}
      onRetry={() => {
        void query.refetch()
      }}
    >
      {passages.map((passage) => {
        const isWhole = passage.kind === "whole"
        const hasSpeakers = passage.preview.some((line) => line.speaker)
        const meta = passageMeta(passage)
        return (
          <li key={passage.id}>
            <Link
              className={ROW_LINK_CLASS}
              params={{ passageId: passage.id }}
              to="/japanese/saved/$passageId"
            >
              <span className="min-w-0 flex-1">
                {isWhole ? (
                  <span className="block truncate" lang="ja">
                    {passage.sourceTitle}
                  </span>
                ) : (
                  <span
                    className={
                      hasSpeakers
                        ? "grid grid-cols-[auto_1fr] items-baseline gap-x-6 gap-y-2.5"
                        : "grid gap-y-2.5"
                    }
                  >
                    {passage.preview.map((line) => (
                      <span className="contents" key={line.startMs}>
                        {hasSpeakers ? (
                          <span className="text-[13px] font-semibold">
                            {line.speaker}
                          </span>
                        ) : null}
                        <span className="font-script-ja" lang="ja">
                          {line.text}
                        </span>
                      </span>
                    ))}
                  </span>
                )}
                <span className="mt-2 block text-[13px] text-muted-foreground tabular-nums">
                  {isWhole ? meta : `${passage.sourceTitle} · ${meta}`}
                </span>
              </span>
              <HugeiconsIcon
                aria-hidden="true"
                className="size-4 shrink-0 text-muted-foreground"
                icon={ArrowRight01Icon}
              />
            </Link>
          </li>
        )
      })}
    </SavedList>
  )
}

function WordList() {
  const notebook = useQuery(orpc.japanese.notebook.summary.queryOptions())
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
      getNextPageParam: (last) => last.nextCursor ?? undefined,
      meta: { silentError: true }
    }),
    enabled: lexiconId !== undefined
  })
  const entries = query.data?.pages.flatMap((page) => page.entries) ?? []
  return (
    <SavedList
      hasMore={query.hasNextPage}
      isEmpty={entries.length === 0}
      isError={notebook.isError || query.isError}
      isLoadingMore={query.isFetchingNextPage}
      isPending={notebook.isPending || (Boolean(lexiconId) && query.isPending)}
      onLoadMore={() => {
        void query.fetchNextPage()
      }}
      onRetry={() => {
        void notebook.refetch()
        if (lexiconId) void query.refetch()
      }}
    >
      {entries.map((entry) => {
        const word = (
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-baseline gap-x-3">
              <span className="font-script-ja text-lg" lang="ja">
                {entry.headword}
              </span>
              {entry.reading && entry.reading !== entry.headword ? (
                <span className="text-[13px] text-muted-foreground" lang="ja">
                  {entry.reading}
                </span>
              ) : null}
              <span className="text-sm">{entry.meanings.join("；")}</span>
            </span>
            {entry.contextSentence ? (
              <span
                className="mt-1.5 block font-script-ja text-sm text-muted-foreground"
                lang="ja"
              >
                {entry.contextSentence}
              </span>
            ) : null}
          </span>
        )
        return (
          <li key={entry.id}>
            {entry.vocabId ? (
              <Link
                className={ROW_LINK_CLASS}
                params={{ id: entry.vocabId }}
                to="/japanese/word/$id"
              >
                {word}
                <HugeiconsIcon
                  aria-hidden="true"
                  className="size-4 shrink-0 text-muted-foreground"
                  icon={ArrowRight01Icon}
                />
              </Link>
            ) : (
              <div className={ROW_CLASS}>{word}</div>
            )}
          </li>
        )
      })}
    </SavedList>
  )
}

/** Everything saved while listening: whole pieces, dialogues, lines and words. */
export function JapaneseSavedView({
  tab,
  onTabChange
}: {
  tab: SavedTab | undefined
  onTabChange: (tab: SavedTab) => void
}) {
  const { t } = useTranslation()
  // Without a choice in the address, start where the latest save went.
  const latest = useQuery({
    ...orpc.passages.list.queryOptions({
      input: { limit: 1 },
      meta: { silentError: true }
    }),
    enabled: tab === undefined
  })
  const current = tab ?? latest.data?.passages[0]?.kind ?? "whole"
  const isChoosing = tab === undefined && latest.isPending

  return (
    <div className="mx-auto flex w-full max-w-[800px] flex-col gap-6 pb-16">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-2xl font-semibold tracking-tight">
          {t("japanese.saved.title")}
        </h1>
        <JapaneseSegmented
          label={t("japanese.saved.title")}
          onChange={onTabChange}
          options={SAVED_TABS.map((value) => ({
            value,
            label: t(`japanese.saved.tabs.${value}`)
          }))}
          size="md"
          value={current}
        />
      </header>
      <div className="flex flex-col">
        {isChoosing ? <ListSkeleton /> : null}
        {!isChoosing && current === "word" ? <WordList /> : null}
        {!isChoosing && current !== "word" ? (
          <PassageList key={current} kind={current} />
        ) : null}
      </div>
    </div>
  )
}
