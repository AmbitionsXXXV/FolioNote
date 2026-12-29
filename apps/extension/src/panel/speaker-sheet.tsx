import { Button, Input } from "@heroui/react"
import { Cancel01Icon, Tick02Icon } from "@hugeicons-pro/core-stroke-rounded"
import { useState } from "react"

import { rememberVoice } from "./speakers"
import type { Speaker } from "./speakers"
import { store, useStored } from "./storage"
import { Icon, IconButton } from "./ui"

const ROW = "flex h-12 w-full items-center px-4 text-left hover:bg-default"

/** Asks whose voice this is and remembers the answer for other videos too. */
export function SpeakerSheet({
  speaker,
  onClose
}: {
  speaker: Speaker
  onClose: () => void
}) {
  const names = useStored("names")
  const [draft, setDraft] = useState<string | null>(null)
  const newName = draft?.trim() ?? ""
  const title = speaker.nameId ? "这是谁" : `${speaker.label} 是谁`

  const choose = async (nameId: string) => {
    onClose()
    await store("voices", (known) =>
      rememberVoice(known, nameId, speaker.voice)
    )
  }
  const addPerson = async () => {
    if (!newName) return
    const id = crypto.randomUUID()
    await store("names", (current) => [
      ...current,
      { id, name: newName, heardAs: [], nicknames: [] }
    ])
    await choose(id)
  }

  return (
    <section
      aria-label={title}
      className="flex max-h-3/5 shrink-0 flex-col border-t border-border bg-background shadow-overlay"
    >
      <div className="flex h-15 shrink-0 items-center pr-2 pl-4">
        <h2 className="flex-1 font-semibold">{title}</h2>
        <IconButton icon={Cancel01Icon} label="关闭" onPress={onClose} />
      </div>
      <ul className="min-h-0 overflow-y-auto pb-2">
        {names.map(({ id, name }) => (
          <li key={id}>
            <button
              aria-pressed={id === speaker.nameId}
              className={ROW}
              onClick={() => choose(id)}
              type="button"
            >
              <span className="flex-1">{name}</span>
              {id === speaker.nameId ? (
                <span className="text-accent">
                  <Icon icon={Tick02Icon} />
                </span>
              ) : null}
            </button>
          </li>
        ))}
        <li>
          {draft === null ? (
            <button
              className={`${ROW} text-accent`}
              onClick={() => setDraft("")}
              type="button"
            >
              新的人
            </button>
          ) : (
            <div className="flex gap-2 px-4 py-1">
              <Input
                aria-label="新的人"
                // eslint-disable-next-line jsx-a11y/no-autofocus
                autoFocus
                className="h-11 flex-1 text-base"
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  // Enter that confirms kana-to-kanji conversion must not submit.
                  const composing =
                    event.nativeEvent.isComposing || event.keyCode === 229
                  if (event.key === "Enter" && !composing) void addPerson()
                }}
                value={draft}
              />
              <Button isDisabled={!newName} onPress={addPerson} size="lg">
                保存
              </Button>
            </div>
          )}
        </li>
      </ul>
    </section>
  )
}
