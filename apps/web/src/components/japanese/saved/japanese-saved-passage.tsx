import { Skeleton } from "@folionote/ui/skeleton"
import { Switch } from "@folionote/ui/switch"
import { formatCueTime } from "@folionote/utils/subtitles"
import { Button } from "@heroui/react"
import {
  ArrowLeft01Icon,
  Delete02Icon,
  LinkSquare02Icon,
  Search01Icon
} from "@hugeicons-pro/core-stroke-rounded"
import { HugeiconsIcon } from "@hugeicons/react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Link, useNavigate } from "@tanstack/react-router"
import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { ConfirmDeleteDialog } from "@/components/confirm-delete-dialog"
import { cn } from "@/lib/utils"
import { orpc } from "@/utils/orpc"

import { JapaneseRuby } from "../japanese-ruby"
import { usePassageMeta } from "./use-passage-meta"

type PassageLine = Awaited<
  ReturnType<typeof orpc.passages.get.call>
>["passage"]["lines"][number]

const ICON_LINK_CLASS =
  "inline-flex size-10 shrink-0 items-center justify-center rounded-xl transition-colors hover:bg-surface-secondary focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none"

const SAVED_WORD_CLASS =
  "text-accent-soft-foreground underline decoration-accent decoration-2 underline-offset-4"

function LineText({
  line,
  showFurigana,
  notebookWords
}: {
  line: PassageLine
  showFurigana: boolean
  notebookWords: ReadonlySet<string>
}) {
  if (!line.words) return line.text
  return line.words.map((word, index) => (
    <JapaneseRuby
      className={
        notebookWords.has(word.baseForm ?? word.text)
          ? SAVED_WORD_CLASS
          : undefined
      }
      key={`${index}-${word.text}`}
      segments={word.ruby ?? [{ text: word.text }]}
      showReading={showFurigana}
    />
  ))
}

const matches = (line: PassageLine, query: string): boolean =>
  [line.text, line.translation, line.speaker].some((text) =>
    text?.toLowerCase().includes(query)
  )

/** One saved line, dialogue or whole piece, readable without the video. */
export function JapaneseSavedPassage({ passageId }: { passageId: string }) {
  const { t } = useTranslation()
  const passageMeta = usePassageMeta()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [showFurigana, setShowFurigana] = useState(true)
  const [showTranslation, setShowTranslation] = useState(true)
  const [search, setSearch] = useState<string | null>(null)
  const [isConfirming, setIsConfirming] = useState(false)
  const detail = useQuery(
    orpc.passages.get.queryOptions({
      input: { id: passageId },
      retry: false,
      meta: { silentError: true }
    })
  )
  const remove = useMutation(
    orpc.passages.remove.mutationOptions({
      onSuccess: async () => {
        await navigate({
          to: "/japanese/saved",
          search: { tab: detail.data?.passage.kind }
        })
        await queryClient.invalidateQueries({ queryKey: orpc.passages.key() })
        toast.success(t("japanese.saved.removedToast"))
      },
      onError: () => toast.error(t("japanese.saved.removeFailed"))
    })
  )
  const notebookWords = useMemo(
    () => new Set(detail.data?.notebookWords),
    [detail.data]
  )

  if (detail.isPending) {
    return (
      <div className="mx-auto w-full max-w-[800px] space-y-6 pb-16">
        <Skeleton className="h-8 w-1/2" />
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-6 w-1/2" />
      </div>
    )
  }
  if (detail.isError) {
    return (
      <div
        className="mx-auto flex w-full max-w-[800px] flex-col items-center gap-3 py-16 text-sm"
        role="alert"
      >
        <p className="text-muted-foreground">{t("japanese.saved.notFound")}</p>
        <Link className="text-primary" to="/japanese/saved">
          {t("japanese.saved.back")}
        </Link>
      </div>
    )
  }

  const { passage } = detail.data
  const isWhole = passage.kind === "whole"
  const query = search?.trim().toLowerCase() ?? ""
  const lines = query
    ? passage.lines.filter((line) => matches(line, query))
    : passage.lines
  const hasSpeakers = passage.lines.some((line) => line.speaker)
  const hasTranslation = passage.lines.some((line) => line.translation)
  const hasFurigana = passage.lines.some((line) => line.words)
  const switches = [
    {
      shown: hasFurigana,
      id: "saved-furigana",
      label: t("japanese.saved.furigana"),
      checked: showFurigana,
      onChange: setShowFurigana
    },
    {
      shown: hasTranslation,
      id: "saved-translation",
      label: t("japanese.saved.translation"),
      checked: showTranslation,
      onChange: setShowTranslation
    }
  ].filter(({ shown }) => shown)

  return (
    <div className="mx-auto w-full max-w-[800px] pb-16">
      <header className="flex flex-wrap items-center gap-x-2 gap-y-3">
        <Link
          aria-label={t("japanese.saved.back")}
          className={cn(ICON_LINK_CLASS, "-ml-3")}
          search={{ tab: passage.kind }}
          to="/japanese/saved"
        >
          <HugeiconsIcon className="size-5" icon={ArrowLeft01Icon} />
        </Link>
        <div className="w-[calc(100%-3rem)] sm:w-auto sm:min-w-0 sm:flex-1">
          <h1 className="truncate text-xl font-semibold" lang="ja">
            {passage.sourceTitle}
          </h1>
          <p className="text-sm text-muted-foreground tabular-nums">
            {passageMeta(passage)}
          </p>
        </div>
        {isWhole ? (
          <Button
            aria-expanded={search !== null}
            aria-label={t("japanese.saved.search")}
            isIconOnly
            onPress={() => setSearch(search === null ? "" : null)}
            variant="ghost"
          >
            <HugeiconsIcon className="size-5" icon={Search01Icon} />
          </Button>
        ) : null}
        <a
          className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:outline-none"
          href={passage.sourceUrl}
          rel="noopener noreferrer"
          target="_blank"
        >
          <HugeiconsIcon
            aria-hidden="true"
            className="size-4"
            icon={LinkSquare02Icon}
          />
          {t("japanese.saved.openSource")}
        </a>
        <Button
          aria-label={t("japanese.saved.remove")}
          isIconOnly
          onPress={() => setIsConfirming(true)}
          variant="ghost"
        >
          <HugeiconsIcon className="size-4.5" icon={Delete02Icon} />
        </Button>
      </header>

      {switches.length > 0 ? (
        <div className="mt-6 flex flex-wrap gap-6">
          {switches.map(({ id, label, checked, onChange }) => (
            <label
              className="flex items-center gap-3 text-sm"
              htmlFor={id}
              key={id}
            >
              {label}
              <Switch checked={checked} id={id} onCheckedChange={onChange} />
            </label>
          ))}
        </div>
      ) : null}

      {search === null ? null : (
        <input
          aria-label={t("japanese.saved.search")}
          // The reader just asked for this field.
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus
          className="mt-6 min-h-11 w-full rounded-xl border border-input bg-background px-4 text-base outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t("japanese.saved.search")}
          type="search"
          value={search}
        />
      )}

      <ol className="mt-6 border-t border-separator pt-4">
        {lines.map((line) => (
          <li
            className="flex flex-wrap items-baseline gap-x-6 py-2.5 [contain-intrinsic-size:auto_78px] [content-visibility:auto] sm:flex-nowrap"
            key={line.startMs}
          >
            {isWhole ? (
              <span className="w-10 shrink-0 text-[13px] text-muted-foreground tabular-nums">
                {formatCueTime(line.startMs)}
              </span>
            ) : null}
            {hasSpeakers ? (
              <span className="shrink-0 text-sm font-semibold sm:w-14">
                {line.speaker}
              </span>
            ) : null}
            <div className="w-full min-w-0 sm:flex-1">
              <p
                className={cn(
                  "font-script-ja text-xl",
                  showFurigana ? "leading-10" : "leading-8"
                )}
                lang="ja"
              >
                <LineText
                  line={line}
                  notebookWords={notebookWords}
                  showFurigana={showFurigana}
                />
              </p>
              {showTranslation && line.translation ? (
                <p
                  className="text-[15px] leading-6 text-muted-foreground"
                  lang="zh"
                >
                  {line.translation}
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
      {lines.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          {t("japanese.saved.noMatch")}
        </p>
      ) : null}

      <ConfirmDeleteDialog
        confirmText={t("japanese.saved.remove")}
        description={t("japanese.saved.removeDescription")}
        isLoading={remove.isPending}
        onConfirm={() => remove.mutate({ id: passageId })}
        onOpenChange={setIsConfirming}
        open={isConfirming}
        title={t("japanese.saved.removeTitle")}
      />
    </div>
  )
}
