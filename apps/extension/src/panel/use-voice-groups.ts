import { useEffect, useRef, useState } from "react"

import type { Turn, VoiceGroup } from "./speakers"

const NONE: VoiceGroup[] = []

/**
 * Everyone heard so far. Towards the end of an episode this takes long enough
 * to make the captions stutter, so it runs beside them.
 */
export function useVoiceGroups(turns: Turn[]): VoiceGroup[] {
  const [groups, setGroups] = useState(NONE)
  const worker = useRef<Worker | null>(null)

  useEffect(() => {
    const started = new Worker(new URL("voices.worker.ts", import.meta.url), {
      type: "module"
    })
    // Answers come in order, so the last one is for the latest turns.
    started.addEventListener("message", (event: MessageEvent<VoiceGroup[]>) =>
      setGroups(event.data)
    )
    worker.current = started
    return () => started.terminate()
  }, [])

  useEffect(() => {
    // eslint-disable-next-line unicorn/require-post-message-target-origin -- Worker.postMessage takes no targetOrigin
    worker.current?.postMessage(turns)
  }, [turns])

  return groups
}
