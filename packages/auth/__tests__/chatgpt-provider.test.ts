import { generateKeyPairSync, sign } from "node:crypto"

import { betterAuth } from "better-auth"
import { memoryAdapter } from "better-auth/adapters/memory"
import { genericOAuth } from "better-auth/plugins/generic-oauth"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import {
  CHATGPT_DISCOVERY_URL,
  createChatGPTProvider
} from "../src/chatgpt-provider"

const ISSUER = "https://auth.openai.com"
const TOKEN_URL = `${ISSUER}/oauth/token`
const JWKS_URL = `${ISSUER}/jwks.json`
const BASE_URL = "http://localhost:3000"
const WEB_URL = "http://localhost:3001"
const CLIENT_ID = "oaiapp_test"
const CLIENT_SECRET = "test-secret"
const EMAIL = "reader@example.test"

const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048
})

const encode = (value: unknown): string =>
  Buffer.from(JSON.stringify(value)).toString("base64url")

function signIdToken(claims: Record<string, unknown>): string {
  const now = Math.floor(Date.now() / 1000)
  const header = encode({ alg: "RS256", kid: "test-key" })
  const payload = encode({
    iss: ISSUER,
    aud: CLIENT_ID,
    sub: "chatgpt-user",
    iat: now,
    exp: now + 300,
    name: "Reader",
    email: EMAIL,
    email_verified: true,
    ...claims
  })
  const signature = sign(
    "RSA-SHA256",
    Buffer.from(`${header}.${payload}`),
    privateKey
  ).toString("base64url")
  return `${header}.${payload}.${signature}`
}

const toCookieHeader = (response: Response): string =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ")

function createTestAuth() {
  const database: Record<string, Record<string, unknown>[]> = {
    user: [],
    session: [],
    account: [],
    verification: []
  }
  const auth = betterAuth({
    baseURL: BASE_URL,
    secret: "test-secret-that-is-at-least-32-characters",
    trustedOrigins: [WEB_URL],
    database: memoryAdapter(database),
    emailAndPassword: { enabled: true },
    account: {
      accountLinking: { enabled: true, requireLocalEmailVerified: false }
    },
    plugins: [
      genericOAuth({
        config: [
          createChatGPTProvider({
            clientId: CLIENT_ID,
            clientSecret: CLIENT_SECRET
          })
        ]
      })
    ]
  })
  return { auth, database }
}

describe("ChatGPT sign-in", () => {
  let idTokenClaims: Record<string, unknown>
  let tokenRequest: Request | undefined

  beforeEach(() => {
    idTokenClaims = {}
    tokenRequest = undefined
    vi.stubGlobal(
      "fetch",
      async (input: string | URL | Request, init?: RequestInit) => {
        const request = new Request(input, init)
        switch (request.url) {
          case CHATGPT_DISCOVERY_URL: {
            return Response.json({
              issuer: ISSUER,
              authorization_endpoint: `${ISSUER}/oauth/authorize`,
              token_endpoint: TOKEN_URL,
              jwks_uri: JWKS_URL,
              id_token_signing_alg_values_supported: ["RS256"]
            })
          }
          case JWKS_URL: {
            const jwk = publicKey.export({ format: "jwk" })
            return Response.json({
              keys: [{ ...jwk, alg: "RS256", kid: "test-key", use: "sig" }]
            })
          }
          case TOKEN_URL: {
            tokenRequest = request
            return Response.json({
              id_token: signIdToken(idTokenClaims),
              token_type: "Bearer"
            })
          }
          default: {
            throw new Error(`Unexpected request: ${request.url}`)
          }
        }
      }
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  /** Runs the whole redirect flow; OpenAI echoes the nonce unless overridden. */
  async function signIn(
    auth: ReturnType<typeof createTestAuth>["auth"],
    claims: Record<string, unknown> = {}
  ) {
    const start = await auth.handler(
      new Request(`${BASE_URL}/api/auth/sign-in/social`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: WEB_URL },
        body: JSON.stringify({
          provider: "chatgpt",
          callbackURL: `${WEB_URL}/activity`,
          errorCallbackURL: `${WEB_URL}/login`
        })
      })
    )
    const { url } = (await start.json()) as { url: string }
    const authorizeParams = new URL(url).searchParams
    idTokenClaims = { nonce: authorizeParams.get("nonce"), ...claims }

    const callback = new URL(`${BASE_URL}/api/auth/callback/chatgpt`)
    callback.searchParams.set("code", "test-code")
    callback.searchParams.set("state", authorizeParams.get("state") ?? "")
    const response = await auth.handler(
      new Request(callback, { headers: { cookie: toCookieHeader(start) } })
    )
    return { authorizeParams, response }
  }

  async function signUpWithPassword(
    auth: ReturnType<typeof createTestAuth>["auth"]
  ): Promise<void> {
    await auth.api.signUpEmail({
      body: { email: EMAIL, name: "Reader", password: "a-long-password" }
    })
  }

  it("creates a session and requests identity scopes only", async () => {
    const { auth, database } = createTestAuth()

    const { authorizeParams, response } = await signIn(auth)

    expect(authorizeParams.get("scope")).toBe("openid profile email")
    expect(authorizeParams.get("code_challenge_method")).toBe("S256")
    expect(authorizeParams.get("redirect_uri")).toBe(
      `${BASE_URL}/api/auth/callback/chatgpt`
    )
    expect(tokenRequest?.headers.get("authorization")).toBe(
      `Basic ${Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString("base64")}`
    )
    expect(response.headers.get("location")).toBe(`${WEB_URL}/activity`)
    expect(database.session).toHaveLength(1)
    expect(database.account).toMatchObject([
      { accountId: "chatgpt-user", providerId: "chatgpt" }
    ])
  })

  it("links to an existing account with the same verified email", async () => {
    const { auth, database } = createTestAuth()
    await signUpWithPassword(auth)

    const { response } = await signIn(auth)

    expect(response.headers.get("location")).toBe(`${WEB_URL}/activity`)
    expect(database.user).toHaveLength(1)
    expect(database.account).toHaveLength(2)
  })

  it("does not link when ChatGPT reports the email as unverified", async () => {
    const { auth, database } = createTestAuth()
    await signUpWithPassword(auth)

    const { response } = await signIn(auth, { email_verified: false })

    expect(response.headers.get("location")).toContain(
      `${WEB_URL}/login?error=account_not_linked`
    )
    expect(database.account).toHaveLength(1)
  })

  it("rejects an ID token with the wrong nonce", async () => {
    const { auth, database } = createTestAuth()

    const { response } = await signIn(auth, { nonce: "replayed" })

    expect(response.headers.get("location")).toContain(
      `${WEB_URL}/login?error=`
    )
    expect(database.user).toHaveLength(0)
  })
})
