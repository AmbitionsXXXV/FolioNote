import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react"
import type { ReactNode } from "react"

import { chatTarget } from "./services"
import type { ServiceProblem } from "./services"
import type { SettingsPage } from "./settings-view"
import { useStored } from "./storage"
import type { TranscriptLine } from "./transcript"
import { lineKey, Translator } from "./translator"

const translator = new Translator()

export const translationOf = (line: TranscriptLine): string | undefined =>
  translator.getState().texts.get(lineKey(line))

/** What stands under a line: its translation, or what stops it from coming. */
export type LineTranslations = (
  line: TranscriptLine,
  active: boolean
) => ReactNode

function Problem({ text, onPress }: { text: string; onPress: () => void }) {
  return (
    <button
      className="text-accent-soft-foreground underline underline-offset-4"
      onClick={(event) => {
        // The line around it would start playing.
        event.stopPropagation()
        onPress()
      }}
      type="button"
    >
      {text}
    </button>
  )
}

export function useTranslations({
  videoUrl,
  lines,
  time,
  onOpenSettings
}: {
  videoUrl: string
  lines: readonly TranscriptLine[]
  time: number
  onOpenSettings: (page: SettingsPage) => void
}): LineTranslations {
  const on = useStored("settings").translation
  const translate = useStored("translate")
  const keys = useStored("keys")
  const local = useStored("local")
  const { texts, problem } = useSyncExternalStore(
    translator.subscribe,
    translator.getState
  )
  const target = useMemo(
    () => chatTarget(translate, keys, local),
    [translate, keys, local]
  )

  useEffect(() => translator.setTime(time), [time])
  useEffect(() => {
    if (on && videoUrl) void translator.want(videoUrl, lines, target)
  }, [on, videoUrl, lines, target])

  const { service } = translate
  const missingSetup = target === null
  const problemText = useCallback(
    (found: ServiceProblem | null): string | null => {
      if (missingSetup) {
        return service === "local" ? "设置本地翻译模型" : "填翻译服务的密钥"
      }
      if (found === "key") return "翻译服务的密钥无效"
      if (found === "model") return "没有这个翻译模型"
      return found ? "没翻译成功，重试" : null
    },
    [missingSetup, service]
  )

  return (line, active) => {
    if (!on) return null
    const text = texts.get(lineKey(line))
    if (text !== undefined) return text
    const message = active ? problemText(problem) : null
    if (!message) return null
    const retryable = !missingSetup && problem === "failed"
    const page = problem === "model" ? "translate-model" : service
    return (
      <Problem
        onPress={() => {
          if (retryable) translator.retry()
          else onOpenSettings(service === "local" ? "local" : page)
        }}
        text={message}
      />
    )
  }
}
