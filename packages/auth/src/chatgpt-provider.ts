import type { GenericOAuthConfig } from "better-auth/plugins/generic-oauth"

/** Also the last segment of the callback URL registered with OpenAI. */
export const CHATGPT_PROVIDER_ID = "chatgpt"

export const CHATGPT_DISCOVERY_URL =
  "https://auth.openai.com/.well-known/openid-configuration"

interface ChatGPTCredentials {
  clientId: string
  clientSecret: string
}

/**
 * "Sign in with ChatGPT", used for identity only: it never requests the scopes
 * that spend the user's ChatGPT plan.
 * https://developers.openai.com/siwc/website
 */
export function createChatGPTProvider({
  clientId,
  clientSecret
}: ChatGPTCredentials): GenericOAuthConfig<typeof CHATGPT_PROVIDER_ID> {
  return {
    providerId: CHATGPT_PROVIDER_ID,
    name: "ChatGPT",
    clientId,
    clientSecret,
    discoveryUrl: CHATGPT_DISCOVERY_URL,
    scopes: ["openid", "profile", "email"],
    tokenEndpointAuth: { method: "client_secret_basic" },
    // Identity comes from the ID token alone, so never fall back to decoding it
    // unverified when discovery is incomplete.
    requireIdTokenVerification: true,
    // Signing out of FolioNote must not sign the user out of ChatGPT.
    disableProviderLogout: true
  }
}
