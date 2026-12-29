import {
  Add01Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  Cancel01Icon
} from "@hugeicons-pro/core-stroke-rounded"
import { useState } from "react"

import type { NameRule } from "./names"
import { store, useStored } from "./storage"
import { Button, Icon, IconButton, PageHeader } from "./ui"

const FIELD =
  "h-11 min-w-0 rounded-lg border border-field-border bg-background px-3"

/** Words as removable chips, plus a field that adds one on Enter or the button. */
function WordChips({
  label,
  addLabel,
  words,
  onChange
}: {
  label: string
  addLabel: string
  words: string[]
  onChange: (words: string[]) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const add = () => {
    const word = draft?.trim()
    if (word && !words.includes(word)) onChange([...words, word])
    setDraft(null)
  }
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {words.map((word) => (
          <span
            className="inline-flex h-9 items-center rounded-lg bg-default pl-3 text-[15px]"
            key={word}
            lang="ja"
          >
            {word}
            <button
              aria-label={`删除 ${word}`}
              className="flex h-9 w-8 items-center justify-center rounded-lg text-muted"
              onClick={() => onChange(words.filter((other) => other !== word))}
              type="button"
            >
              <Icon icon={Cancel01Icon} size={14} />
            </button>
          </span>
        ))}
        {draft === null ? (
          <button
            aria-label={addLabel}
            className="flex size-9 items-center justify-center rounded-lg text-accent"
            onClick={() => setDraft("")}
            type="button"
          >
            <Icon icon={Add01Icon} />
          </button>
        ) : (
          <input
            aria-label={addLabel}
            // eslint-disable-next-line jsx-a11y/no-autofocus
            autoFocus
            className="h-9 w-28 rounded-lg border border-field-border bg-background px-3 text-[15px]"
            lang="ja"
            onBlur={add}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              // Enter that confirms kana-to-kanji conversion must not submit.
              const composing =
                event.nativeEvent.isComposing || event.keyCode === 229
              if (event.key === "Enter" && !composing) add()
            }}
            value={draft}
          />
        )}
      </div>
    </fieldset>
  )
}

function NameEditor({
  rule,
  isNew,
  onClose
}: {
  rule: NameRule
  isNew: boolean
  onClose: () => void
}) {
  const [draft, setDraft] = useState(rule)
  const save = async () => {
    const saved = { ...draft, name: draft.name.trim() }
    await store("names", (names) =>
      isNew
        ? [...names, saved]
        : names.map((name) => (name.id === saved.id ? saved : name))
    )
    onClose()
  }
  const remove = async () => {
    await store("names", (names) => names.filter(({ id }) => id !== rule.id))
    onClose()
  }
  return (
    <>
      <PageHeader>
        <IconButton icon={ArrowLeft01Icon} label="返回" onClick={onClose} />
        <h1 className="flex-1 font-semibold">{rule.name || "添加人名"}</h1>
      </PageHeader>
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 py-5">
        <label className="flex flex-col gap-2 text-sm font-medium">
          写成
          <input
            className={`${FIELD} text-base font-normal`}
            onChange={(event) =>
              setDraft({ ...draft, name: event.target.value })
            }
            value={draft.name}
          />
        </label>
        <WordChips
          addLabel="添加要改掉的写法"
          label="听成这些时改掉"
          onChange={(heardAs) => setDraft({ ...draft, heardAs })}
          words={draft.heardAs}
        />
        <WordChips
          addLabel="添加昵称"
          label="保留原样的昵称"
          onChange={(nicknames) => setDraft({ ...draft, nicknames })}
          words={draft.nicknames}
        />
      </div>
      <footer className="flex shrink-0 gap-2 border-t border-separator p-4">
        {isNew ? null : (
          <Button className="flex-1" onClick={remove}>
            删除
          </Button>
        )}
        <Button
          className="flex-2"
          disabled={draft.name.trim() === ""}
          onClick={save}
          primary
        >
          保存
        </Button>
      </footer>
    </>
  )
}

export function NamesView({ onClose }: { onClose: () => void }) {
  const names = useStored("names")
  const [editing, setEditing] = useState<NameRule | null>(null)
  if (editing) {
    return (
      <NameEditor
        isNew={!names.some(({ id }) => id === editing.id)}
        onClose={() => setEditing(null)}
        rule={editing}
      />
    )
  }
  return (
    <>
      <PageHeader>
        <IconButton icon={ArrowLeft01Icon} label="返回" onClick={onClose} />
        <h1 className="flex-1 font-semibold">人名写法</h1>
        <IconButton
          icon={Add01Icon}
          label="添加人名"
          onClick={() =>
            setEditing({
              id: crypto.randomUUID(),
              name: "",
              heardAs: [],
              nicknames: []
            })
          }
        />
      </PageHeader>
      <ul className="min-h-0 flex-1 overflow-y-auto">
        {names.map((rule) => (
          <li className="border-b border-separator" key={rule.id}>
            <button
              className="flex min-h-17 w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-default"
              onClick={() => setEditing(rule)}
              type="button"
            >
              <span className="min-w-0 flex-1">
                {rule.name}
                <span className="block text-sm text-muted" lang="ja">
                  {rule.heardAs.join("、")}
                </span>
              </span>
              <span className="text-muted">
                <Icon icon={ArrowRight01Icon} size={18} />
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}
