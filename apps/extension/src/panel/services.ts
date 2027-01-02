/** Who does the work: this Mac, or a cloud service with the reader's own key. */
export type ServiceId = "local" | "gemini" | "openai"
export type CloudId = Exclude<ServiceId, "local">

export const SERVICE_NAMES: Record<ServiceId, string> = {
  local: "本地",
  gemini: "Gemini",
  openai: "OpenAI"
}

export const SERVICE_IDS: readonly ServiceId[] = ["local", "gemini", "openai"]

export interface TaskSettings {
  service: ServiceId
  /** Kept per service, so switching back finds the earlier choice. */
  models: Record<ServiceId, string>
}

export interface LocalTranslation {
  /** An OpenAI-compatible address on this Mac, such as Ollama's. */
  url: string
  model: string
}

export type ServiceKeys = Record<CloudId, string>

export const DEFAULT_WHISPER = "mlx-community/whisper-large-v3-turbo"

export const DEFAULT_TRANSCRIBE: TaskSettings = {
  service: "local",
  models: {
    local: DEFAULT_WHISPER,
    gemini: "gemini-3.5-transcribe",
    openai: "gpt-transcribe"
  }
}

export const DEFAULT_TRANSLATE: TaskSettings = {
  service: "gemini",
  models: {
    local: "",
    gemini: "gemini-3.1-flash-lite",
    openai: "gpt-6-luna"
  }
}

export const DEFAULT_LOCAL: LocalTranslation = {
  url: "http://localhost:11434/v1",
  model: ""
}

const GEMINI_API = "https://generativelanguage.googleapis.com/v1beta"
const OPENAI_API = "https://api.openai.com/v1"
const REQUEST_TIMEOUT_MS = 60_000
const CHECK_TIMEOUT_MS = 10_000

export type ServiceProblem = "key" | "model" | "failed"

export class ServiceError extends Error {
  readonly problem: ServiceProblem

  constructor(problem: ServiceProblem, message: string) {
    super(message)
    this.name = "ServiceError"
    this.problem = problem
  }
}

export const problemOf = (error: unknown): ServiceProblem =>
  error instanceof ServiceError ? error.problem : "failed"

const REFUSED = new Set([401, 403])
const NOT_FOUND = 404
/** Gemini answers a wrong key with 400 instead of 401. */
const GEMINI_BAD_KEY = "API_KEY_INVALID"

function problemIn(status: number, body: string): ServiceProblem {
  if (REFUSED.has(status) || body.includes(GEMINI_BAD_KEY)) return "key"
  return status === NOT_FOUND ? "model" : "failed"
}

export async function requestJson(
  url: string,
  init: RequestInit,
  timeout = REQUEST_TIMEOUT_MS
): Promise<unknown> {
  const response = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(timeout)
  })
  const body = await response.text()
  if (!response.ok) {
    throw new ServiceError(
      problemIn(response.status, body),
      `${response.status}: ${body.slice(0, 300)}`
    )
  }
  return JSON.parse(body)
}

export const geminiUrl = (path: string): string => `${GEMINI_API}/${path}`
export const openaiUrl = (path: string): string => `${OPENAI_API}/${path}`

export const cloudHeaders = (
  service: CloudId,
  key: string
): Record<string, string> =>
  service === "gemini"
    ? { "x-goog-api-key": key }
    : { authorization: `Bearer ${key}` }

/** Throws a ServiceError when the key, or the model with it, can't be used. */
export async function checkCloud(
  service: CloudId,
  key: string,
  model?: string
): Promise<void> {
  const path = model ? `models/${encodeURIComponent(model)}` : "models"
  const url = service === "gemini" ? geminiUrl(path) : openaiUrl(path)
  await requestJson(
    url,
    { headers: cloudHeaders(service, key) },
    CHECK_TIMEOUT_MS
  )
}

const TRAILING_SLASHES = /\/+$/u

export const chatUrl = (base: string, path: string): string =>
  `${base.replace(TRAILING_SLASHES, "")}/${path}`

export async function checkLocal({
  url,
  model
}: LocalTranslation): Promise<void> {
  const list = (await requestJson(
    chatUrl(url, "models"),
    {},
    CHECK_TIMEOUT_MS
  )) as { data?: { id: string }[] }
  if (!list.data?.some(({ id }) => id === model)) {
    throw new ServiceError("model", `${model} is not installed`)
  }
}

/** Where OpenAI-style chat requests for a service go. */
export interface ChatTarget {
  url: string
  headers: Record<string, string>
  model: string
}

/** Null while the service still lacks its key or its model. */
export function chatTarget(
  { service, models }: TaskSettings,
  keys: ServiceKeys,
  local: LocalTranslation
): ChatTarget | null {
  if (service === "local") {
    if (!(local.url && local.model)) return null
    return {
      url: chatUrl(local.url, "chat/completions"),
      headers: {},
      model: local.model
    }
  }
  const key = keys[service]
  if (!key) return null
  return {
    url:
      service === "gemini"
        ? geminiUrl("openai/chat/completions")
        : openaiUrl("chat/completions"),
    headers: { authorization: `Bearer ${key}` },
    model: models[service]
  }
}
