import { Button } from "@folionote/ui/button"
import { Spinner } from "@folionote/ui/spinner"
import { useTranslation } from "react-i18next"

import { BrandLogo } from "@/components/brand-logo"
import { useSocialAuth } from "@/hooks/use-social-auth"

/**
 * OpenAI only issues clients to approved partners, so the button stays hidden
 * until the server has credentials and this flag is turned on.
 */
const IS_CHATGPT_SIGN_IN_ENABLED =
  import.meta.env.VITE_CHATGPT_SIGN_IN_ENABLED === "true"

interface ChatGPTAuthButtonProps {
  callbackURL: string
  errorCallbackURL: string
  errorMessageKey: string
}

/** "Continue with ChatGPT" button shared by the sign-in and sign-up forms. */
export function ChatGPTAuthButton({
  callbackURL,
  errorCallbackURL,
  errorMessageKey
}: ChatGPTAuthButtonProps) {
  const { t } = useTranslation()
  const chatgptAuth = useSocialAuth({
    provider: "chatgpt",
    callbackURL,
    errorCallbackURL,
    errorMessageKey
  })

  if (!IS_CHATGPT_SIGN_IN_ENABLED) {
    return null
  }

  return (
    <Button
      className="w-full gap-2 transition-all duration-200 hover:shadow-md active:scale-95"
      data-oai-siwc-button
      disabled={chatgptAuth.isPending}
      onClick={() => chatgptAuth.mutate()}
      type="button"
      variant="outline"
    >
      {chatgptAuth.isPending ? (
        <Spinner className="size-5" />
      ) : (
        <BrandLogo brand="openai" className="size-5" />
      )}
      <span>{t("auth.continueWithChatGPT")}</span>
    </Button>
  )
}
