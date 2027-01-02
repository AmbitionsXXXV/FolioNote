import { Button, Label, Popover, Separator, Switch } from "@heroui/react"
import {
  ArrowRight01Icon,
  PreferenceHorizontalIcon
} from "@hugeicons-pro/core-stroke-rounded"
import { useState } from "react"

import { store, useStored } from "./storage"
import type { Settings } from "./storage"
import { Icon, IconButton } from "./ui"

const SWITCHES: { key: keyof Settings; label: string }[] = [
  { key: "furigana", label: "假名" },
  { key: "translation", label: "翻译" },
  { key: "listenFirst", label: "先听后看" },
  { key: "pauseEachLine", label: "每句停一下" }
]

export function DisplayMenu({
  onOpenSettings
}: {
  onOpenSettings: () => void
}) {
  const settings = useStored("settings")
  const [isOpen, setIsOpen] = useState(false)
  return (
    <Popover isOpen={isOpen} onOpenChange={setIsOpen}>
      <IconButton icon={PreferenceHorizontalIcon} label="显示设置" />
      <Popover.Content className="w-60" placement="bottom end">
        <Popover.Dialog aria-label="显示设置" className="p-1">
          {SWITCHES.map(({ key, label }) => (
            <Switch
              className="w-full"
              isSelected={settings[key]}
              key={key}
              onChange={(on) =>
                store("settings", (current) => ({ ...current, [key]: on }))
              }
            >
              <Switch.Content className="h-12 w-full justify-between px-3">
                <Label>{label}</Label>
                <Switch.Control>
                  <Switch.Thumb />
                </Switch.Control>
              </Switch.Content>
            </Switch>
          ))}
          <Separator className="my-1" />
          <Button
            className="h-12 justify-between px-3 font-medium"
            fullWidth
            onPress={() => {
              setIsOpen(false)
              onOpenSettings()
            }}
            variant="ghost"
          >
            设置
            <Icon icon={ArrowRight01Icon} size={18} />
          </Button>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  )
}
