import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import { App } from "./app"

import "./panel.css"
import { Session } from "./session"
import { loadStorage } from "./storage"
import { followSystemTheme } from "./theme"

followSystemTheme()

const tabId = Number(new URLSearchParams(location.search).get("tab"))
const root = document.querySelector("#root")
if (!(root && tabId)) throw new Error("The panel needs a tab to follow")

await loadStorage()
const session = new Session(tabId)
createRoot(root).render(
  <StrictMode>
    <div className="flex h-full flex-col overflow-hidden">
      <App session={session} />
    </div>
  </StrictMode>
)
await session.start()
