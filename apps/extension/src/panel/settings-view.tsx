import {
  Button,
  FieldError,
  Input,
  Label,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup
} from "@heroui/react"
import {
  ArrowLeft01Icon,
  ArrowRight01Icon,
  Tick02Icon
} from "@hugeicons-pro/core-stroke-rounded"
import { useState } from "react"
import type { ReactNode } from "react"

import { NamesView } from "./names-view"
import {
  checkCloud,
  checkLocal,
  DEFAULT_LOCAL,
  DEFAULT_TRANSCRIBE,
  DEFAULT_TRANSLATE,
  problemOf,
  SERVICE_IDS,
  SERVICE_NAMES
} from "./services"
import type {
  CloudId,
  ServiceId,
  ServiceProblem,
  TaskSettings
} from "./services"
import { store, useStored } from "./storage"
import type { Settings } from "./storage"
import { Icon, IconButton, PageHeader } from "./ui"

type Task = "transcribe" | "translate"

export type SettingsPage =
  | "settings"
  | "names"
  | ServiceId
  | "transcribe-model"
  | "translate-model"

const WHISPER_PREFIX = "mlx-community/whisper-"
const shortModel = (model: string): string => model.replace(WHISPER_PREFIX, "")

function Page({
  title,
  onBack,
  children,
  footer
}: {
  title: string
  onBack: () => void
  children: ReactNode
  footer?: ReactNode
}) {
  return (
    <>
      <PageHeader>
        <IconButton icon={ArrowLeft01Icon} label="返回" onPress={onBack} />
        <h1 className="flex-1 font-semibold">{title}</h1>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      {footer ? (
        <footer className="flex shrink-0 gap-2 border-t border-separator p-4">
          {footer}
        </footer>
      ) : null}
    </>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-b border-separator px-4 pt-4 pb-2 last:border-b-0">
      <h2 className="mb-2 text-sm font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function Row({
  label,
  value,
  onPress
}: {
  label: string
  value?: string
  onPress?: () => void
}) {
  const content = (
    <>
      <span className="flex-1 text-left">{label}</span>
      <span className="truncate text-sm font-normal text-muted">{value}</span>
    </>
  )
  if (!onPress) return <p className="flex h-12 items-center gap-3">{content}</p>
  return (
    <button
      className="flex h-12 w-full items-center gap-3"
      onClick={onPress}
      type="button"
    >
      {content}
      <span className="text-muted">
        <Icon icon={ArrowRight01Icon} size={18} />
      </span>
    </button>
  )
}

function SettingSwitch({
  setting,
  label
}: {
  setting: keyof Settings
  label: string
}) {
  return (
    <Switch
      className="w-full"
      isSelected={useStored("settings")[setting]}
      onChange={(on) =>
        store("settings", (current) => ({ ...current, [setting]: on }))
      }
    >
      <Switch.Content className="h-12 w-full justify-between">
        <Label className="text-base font-normal">{label}</Label>
        <Switch.Control>
          <Switch.Thumb />
        </Switch.Control>
      </Switch.Content>
    </Switch>
  )
}

function ServicePicker({ task, label }: { task: Task; label: string }) {
  const { service } = useStored(task)
  return (
    <ToggleButtonGroup
      aria-label={label}
      className="service-picker"
      disallowEmptySelection
      fullWidth
      isDetached
      onSelectionChange={([picked]) =>
        store(task, (current) => ({ ...current, service: picked as ServiceId }))
      }
      selectedKeys={[service]}
      selectionMode="single"
    >
      {SERVICE_IDS.map((id) => (
        <ToggleButton id={id} key={id}>
          {SERVICE_NAMES[id]}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  )
}

function MainPage({
  localModels,
  onOpen,
  onClose
}: {
  localModels: readonly string[]
  onOpen: (page: SettingsPage) => void
  onClose: () => void
}) {
  const transcribe = useStored("transcribe")
  const translate = useStored("translate")
  const keys = useStored("keys")
  const local = useStored("local")
  const names = useStored("names")
  const keyState = (id: CloudId) => (keys[id] ? "已填密钥" : "未填密钥")
  // One model on this Mac leaves nothing to choose.
  const canPickModel = transcribe.service !== "local" || localModels.length > 1
  return (
    <Page onBack={onClose} title="设置">
      <Group title="听写">
        <ServicePicker label="听写服务" task="transcribe" />
        <Row
          label="模型"
          onPress={canPickModel ? () => onOpen("transcribe-model") : undefined}
          value={shortModel(transcribe.models[transcribe.service])}
        />
      </Group>
      <Group title="翻译">
        <SettingSwitch label="显示翻译" setting="translation" />
        <ServicePicker label="翻译服务" task="translate" />
        <Row
          label="模型"
          onPress={() =>
            onOpen(translate.service === "local" ? "local" : "translate-model")
          }
          value={
            translate.service === "local"
              ? local.model || "未设置"
              : translate.models[translate.service]
          }
        />
      </Group>
      <Group title="说话人">
        <SettingSwitch label="区分说话人" setting="speakers" />
        <Row
          label="人物"
          onPress={() => onOpen("names")}
          value={`${names.length} 位`}
        />
      </Group>
      <Group title="服务">
        <Row
          label="Gemini"
          onPress={() => onOpen("gemini")}
          value={keyState("gemini")}
        />
        <Row
          label="OpenAI"
          onPress={() => onOpen("openai")}
          value={keyState("openai")}
        />
        <Row
          label="本地翻译模型"
          onPress={() => onOpen("local")}
          value={local.model || "未设置"}
        />
      </Group>
    </Page>
  )
}

const PROBLEM_TEXT: Record<ServiceProblem, string> = {
  key: "密钥无效",
  model: "没有这个模型",
  failed: "连不上，请再试一次"
}

/** Runs a check before saving and keeps what went wrong for the field. */
function useCheckedSave(onSaved: () => void) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  return {
    busy,
    problem: error ? problemOf(error) : null,
    clear: () => setError(null),
    save: async (check: () => Promise<void>, keep: () => Promise<void>) => {
      setBusy(true)
      setError(null)
      try {
        await check()
        await keep()
        onSaved()
      } catch (error_) {
        console.error("The check failed:", error_)
        setError(error_ ?? new Error("Unknown"))
      } finally {
        setBusy(false)
      }
    }
  }
}

function CheckFooter({
  canRemove,
  canSave,
  busy,
  onRemove,
  onSave
}: {
  canRemove: boolean
  canSave: boolean
  busy: boolean
  onRemove?: () => void
  onSave: () => void
}) {
  return (
    <>
      {canRemove ? (
        <Button
          className="flex-1"
          isDisabled={busy}
          onPress={onRemove}
          size="lg"
          variant="tertiary"
        >
          删除
        </Button>
      ) : null}
      <Button
        className="flex-2"
        isDisabled={busy || !canSave}
        onPress={onSave}
        size="lg"
      >
        {busy ? "检查中" : "检查并保存"}
      </Button>
    </>
  )
}

function KeyPage({
  service,
  onBack
}: {
  service: CloudId
  onBack: () => void
}) {
  const saved = useStored("keys")[service]
  const [draft, setDraft] = useState(saved)
  const { busy, problem, clear, save } = useCheckedSave(onBack)
  const key = draft.trim()
  const keep = (value: string) =>
    store("keys", (keys) => ({ ...keys, [service]: value }))
  return (
    <Page
      footer={
        <CheckFooter
          busy={busy}
          canRemove={saved !== ""}
          canSave={key !== ""}
          onRemove={async () => {
            await keep("")
            onBack()
          }}
          onSave={() =>
            save(
              () => checkCloud(service, key),
              () => keep(key)
            )
          }
        />
      }
      onBack={onBack}
      title={SERVICE_NAMES[service]}
    >
      <div className="px-4 py-5">
        <TextField
          isInvalid={problem !== null}
          onChange={(value) => {
            setDraft(value)
            clear()
          }}
          type="password"
          value={draft}
        >
          <Label>密钥</Label>
          <Input
            autoComplete="off"
            className="h-11 text-base"
            spellCheck="false"
          />
          <FieldError>{PROBLEM_TEXT[problem ?? "failed"]}</FieldError>
        </TextField>
      </div>
    </Page>
  )
}

function LocalPage({ onBack }: { onBack: () => void }) {
  const saved = useStored("local")
  const [draft, setDraft] = useState(saved)
  const { busy, problem, clear, save } = useCheckedSave(onBack)
  const local = { url: draft.url.trim(), model: draft.model.trim() }
  const change = (part: Partial<typeof draft>) => {
    setDraft({ ...draft, ...part })
    clear()
  }
  return (
    <Page
      footer={
        <CheckFooter
          busy={busy}
          canRemove={saved.model !== ""}
          canSave={local.url !== "" && local.model !== ""}
          onRemove={async () => {
            await store("local", () => DEFAULT_LOCAL)
            onBack()
          }}
          onSave={() =>
            save(
              () => checkLocal(local),
              () => store("local", () => local)
            )
          }
        />
      }
      onBack={onBack}
      title="本地翻译模型"
    >
      <div className="flex flex-col gap-6 px-4 py-5">
        <TextField
          isInvalid={problem !== null && problem !== "model"}
          onChange={(url) => change({ url })}
          value={draft.url}
        >
          <Label>地址</Label>
          <Input
            className="h-11 text-base"
            inputMode="url"
            spellCheck="false"
          />
          <FieldError>{PROBLEM_TEXT.failed}</FieldError>
        </TextField>
        <TextField
          isInvalid={problem === "model"}
          onChange={(model) => change({ model })}
          value={draft.model}
        >
          <Label>模型</Label>
          <Input className="h-11 text-base" spellCheck="false" />
          <FieldError>{PROBLEM_TEXT.model}</FieldError>
        </TextField>
      </div>
    </Page>
  )
}

const saveModel = (task: Task, model: string): Promise<void> =>
  store(task, (current) => ({
    ...current,
    models: { ...current.models, [current.service]: model }
  }))

function LocalModelPage({
  models,
  onBack
}: {
  models: readonly string[]
  onBack: () => void
}) {
  const chosen = useStored("transcribe").models.local
  return (
    <Page onBack={onBack} title="模型">
      <ul>
        {models.map((model) => (
          <li className="border-b border-separator" key={model}>
            <button
              aria-pressed={model === chosen}
              className="flex h-13 w-full items-center gap-3 px-4 text-left hover:bg-default"
              onClick={async () => {
                await saveModel("transcribe", model)
                onBack()
              }}
              type="button"
            >
              <span className="flex-1">{shortModel(model)}</span>
              {model === chosen ? (
                <span className="text-accent">
                  <Icon icon={Tick02Icon} />
                </span>
              ) : null}
            </button>
          </li>
        ))}
      </ul>
    </Page>
  )
}

function CloudModelPage({
  task,
  settings,
  service,
  onBack
}: {
  task: Task
  settings: TaskSettings
  service: CloudId
  onBack: () => void
}) {
  const key = useStored("keys")[service]
  const [draft, setDraft] = useState(settings.models[service])
  const { busy, problem, clear, save } = useCheckedSave(onBack)
  const model = draft.trim()
  const defaults =
    task === "transcribe" ? DEFAULT_TRANSCRIBE : DEFAULT_TRANSLATE
  return (
    <Page
      footer={
        <CheckFooter
          busy={busy}
          canRemove={false}
          canSave={model !== ""}
          onSave={() =>
            save(
              // Without a key there is nothing to ask yet.
              async () => {
                if (key) await checkCloud(service, key, model)
              },
              () => saveModel(task, model)
            )
          }
        />
      }
      onBack={onBack}
      title={SERVICE_NAMES[service]}
    >
      <div className="px-4 py-5">
        <TextField
          isInvalid={problem !== null}
          onChange={(value) => {
            setDraft(value)
            clear()
          }}
          value={draft}
        >
          <Label>模型</Label>
          <Input
            className="h-11 text-base"
            placeholder={defaults.models[service]}
            spellCheck="false"
          />
          <FieldError>{PROBLEM_TEXT[problem ?? "failed"]}</FieldError>
        </TextField>
      </div>
    </Page>
  )
}

export function SettingsView({
  page,
  localModels,
  onOpen,
  onClose
}: {
  page: SettingsPage
  localModels: readonly string[]
  onOpen: (page: SettingsPage) => void
  onClose: () => void
}) {
  const tasks = {
    transcribe: useStored("transcribe"),
    translate: useStored("translate")
  }
  const back = () => onOpen("settings")
  switch (page) {
    case "names": {
      return <NamesView onClose={back} />
    }
    case "local": {
      return <LocalPage onBack={back} />
    }
    case "gemini":
    case "openai": {
      return <KeyPage key={page} onBack={back} service={page} />
    }
    case "transcribe-model":
    case "translate-model": {
      const task = page === "transcribe-model" ? "transcribe" : "translate"
      const { service } = tasks[task]
      if (service === "local") {
        return <LocalModelPage models={localModels} onBack={back} />
      }
      return (
        <CloudModelPage
          onBack={back}
          service={service}
          settings={tasks[task]}
          task={task}
        />
      )
    }
    default: {
      return (
        <MainPage localModels={localModels} onClose={onClose} onOpen={onOpen} />
      )
    }
  }
}
