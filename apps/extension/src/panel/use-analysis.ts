import type { AnalyzedText } from "@folionote/japanese"
import { useEffect, useState } from "react"

import type { AnalyzeReply, AnalyzeRequest } from "./analyzer.worker"

const cache = new Map<string, Promise<AnalyzedText | null>>()
const waiting = new Map<number, (analysis: AnalyzedText | null) => void>()
let worker: Worker | null = null
let nextId = 1

function getWorker(): Worker {
  if (worker) return worker
  worker = new Worker(new URL("analyzer.worker.ts", import.meta.url), {
    type: "module"
  })
  worker.addEventListener("message", (event: MessageEvent<AnalyzeReply>) => {
    waiting.get(event.data.id)?.(event.data.analysis)
    waiting.delete(event.data.id)
  })
  return worker
}

export function analyze(text: string): Promise<AnalyzedText | null> {
  const cached = cache.get(text)
  if (cached) return cached
  const request: AnalyzeRequest = { id: nextId++, text }
  const result = new Promise<AnalyzedText | null>((resolve) => {
    waiting.set(request.id, resolve)
    // eslint-disable-next-line unicorn/require-post-message-target-origin -- Worker.postMessage takes no targetOrigin
    getWorker().postMessage(request)
  })
  cache.set(text, result)
  return result
}

/** Words and furigana of a line; `ready` also when there are none to be had. */
export function useAnalysis(text: string): {
  analysis: AnalyzedText | null
  ready: boolean
} {
  const [done, setDone] = useState<{
    text: string
    analysis: AnalyzedText | null
  } | null>(null)
  useEffect(() => {
    let current = true
    void analyze(text).then((result) => {
      if (current) setDone({ text, analysis: result })
    })
    return () => {
      current = false
    }
  }, [text])
  return done?.text === text
    ? { analysis: done.analysis, ready: true }
    : { analysis: null, ready: false }
}
