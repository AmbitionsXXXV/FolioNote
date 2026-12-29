import { Button, Input, Label, Tag, TagGroup, TextField } from "@heroui/react"
import {
  Add01Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon
} from "@hugeicons-pro/core-stroke-rounded"
import { useState } from "react"

import type { NameRule } from "./names"
import { store, useStored } from "./storage"
import { Icon, IconButton, PageHeader } from "./ui"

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
    <div className="flex flex-wrap items-end gap-2">
      <TagGroup
        onRemove={(removed) =>
          onChange(words.filter((word) => !removed.has(word)))
        }
        size="lg"
      >
        <Label>{label}</Label>
        <TagGroup.List>
          {words.map((word) => (
            <Tag
              className="h-9 px-3 text-[15px]"
              id={word}
              key={word}
              lang="ja"
              textValue={word}
            >
              {word}
              <Tag.RemoveButton aria-label={`删除 ${word}`} />
            </Tag>
          ))}
        </TagGroup.List>
      </TagGroup>
      {draft === null ? (
        <IconButton
          className="size-9 text-accent"
          icon={Add01Icon}
          label={addLabel}
          onPress={() => setDraft("")}
        />
      ) : (
        <Input
          aria-label={addLabel}
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus
          className="h-9 w-40 text-base"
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
  )
}

const forgetVoice = (nameId: string): Promise<void> =>
  store("voices", ({ [nameId]: _, ...others }) => others)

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
  const hasVoice = (useStored("voices")[rule.id] ?? []).length > 0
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
    await forgetVoice(rule.id)
    onClose()
  }
  return (
    <>
      <PageHeader>
        <IconButton icon={ArrowLeft01Icon} label="返回" onPress={onClose} />
        <h1 className="flex-1 font-semibold">{rule.name || "添加人名"}</h1>
      </PageHeader>
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 py-5">
        <TextField
          onChange={(name) => setDraft({ ...draft, name })}
          value={draft.name}
        >
          <Label>写成</Label>
          <Input className="h-11 text-base" />
        </TextField>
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
        {hasVoice ? (
          <div className="flex items-center">
            <p className="flex-1">
              <span className="mb-2 block text-sm">声音</span>
              已记住
            </p>
            <Button
              onPress={() => forgetVoice(rule.id)}
              size="lg"
              variant="tertiary"
            >
              忘记
            </Button>
          </div>
        ) : null}
      </div>
      <footer className="flex shrink-0 gap-2 border-t border-separator p-4">
        {isNew ? null : (
          <Button
            className="flex-1"
            onPress={remove}
            size="lg"
            variant="tertiary"
          >
            删除
          </Button>
        )}
        <Button
          className="flex-2"
          isDisabled={draft.name.trim() === ""}
          onPress={save}
          size="lg"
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
        <IconButton icon={ArrowLeft01Icon} label="返回" onPress={onClose} />
        <h1 className="flex-1 font-semibold">人物</h1>
        <IconButton
          icon={Add01Icon}
          label="添加人名"
          onPress={() =>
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
