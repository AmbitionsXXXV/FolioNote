import { useSyncExternalStore } from "react"

/**
 * A short window after the onboarding draft lands on a new account (the
 * note, word and plan written, queries refetched). Today eases its sections
 * only then; on any other launch it shows the final layout without motion.
 */
const LANDING_WINDOW_MS = 4000

let isLanding = false
let endTimer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<() => void>()

const notify = () => {
  for (const listener of listeners) listener()
}

export function markOnboardingLanding() {
  isLanding = true
  notify()
  if (endTimer) clearTimeout(endTimer)
  endTimer = setTimeout(() => {
    isLanding = false
    endTimer = null
    notify()
  }, LANDING_WINDOW_MS)
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const useIsOnboardingLanding = () =>
  useSyncExternalStore(subscribe, () => isLanding)
