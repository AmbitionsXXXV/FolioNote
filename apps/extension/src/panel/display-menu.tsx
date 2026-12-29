import {
  ArrowRight01Icon,
  PreferenceHorizontalIcon
} from "@hugeicons-pro/core-stroke-rounded"
import { useRef } from "react"

import { store, useStored } from "./storage"
import type { Settings } from "./storage"
import { Icon, IconButton } from "./ui"

const SWITCHES: { key: keyof Settings; label: string }[] = [
  { key: "furigana", label: "假名" },
  { key: "listenFirst", label: "先听后看" },
  { key: "pauseEachLine", label: "每句停一下" }
]

const MENU_ID = "display-menu"

export function DisplayMenu({ onOpenNames }: { onOpenNames: () => void }) {
  const settings = useStored("settings")
  const menu = useRef<HTMLDivElement>(null)
  return (
    <>
      <IconButton
        icon={PreferenceHorizontalIcon}
        label="显示设置"
        popoverTarget={MENU_ID}
      />
      {/* The browser's own popover closes on Esc and outside clicks. */}
      <div
        aria-label="显示设置"
        className="fixed inset-auto top-14 right-2 m-0 w-60 rounded-lg border border-border bg-overlay py-1 text-foreground shadow-overlay"
        id={MENU_ID}
        popover="auto"
        ref={menu}
        role="dialog"
      >
        {SWITCHES.map(({ key, label }) => (
          <button
            aria-checked={settings[key]}
            className="flex h-12 w-full items-center justify-between px-4 text-[15px]"
            key={key}
            onClick={() =>
              store("settings", (current) => ({
                ...current,
                [key]: !current[key]
              }))
            }
            role="switch"
            type="button"
          >
            {label}
            <span
              className={`flex h-6 w-10 rounded-full p-0.5 ${settings[key] ? "justify-end bg-accent" : "bg-field-border"}`}
            >
              <span className="size-5 rounded-full bg-white" />
            </span>
          </button>
        ))}
        <button
          className="mt-1 flex h-12 w-full items-center justify-between border-t border-separator pr-3 pl-4 text-[15px]"
          onClick={() => {
            menu.current?.hidePopover()
            onOpenNames()
          }}
          type="button"
        >
          人名写法
          <span className="text-muted">
            <Icon icon={ArrowRight01Icon} size={18} />
          </span>
        </button>
      </div>
    </>
  )
}
