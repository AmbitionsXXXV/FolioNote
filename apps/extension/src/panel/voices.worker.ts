import { groupTurns } from "./speakers"
import type { Turn } from "./speakers"

self.addEventListener("message", (event: MessageEvent<Turn[]>) => {
  // eslint-disable-next-line unicorn/require-post-message-target-origin -- a worker's postMessage takes no targetOrigin
  self.postMessage(groupTurns(event.data))
})
