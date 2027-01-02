import { passageMeta } from "@folionote/utils/passages"
import { useTranslation } from "react-i18next"

/** Where a passage sits in its video, in the reader's language. */
export function usePassageMeta() {
  const { t } = useTranslation()
  return (passage: Parameters<typeof passageMeta>[0]): string =>
    passageMeta(passage, {
      lineCount: (count) => t("japanese.saved.lineCount", { count }),
      covered: (time) => t("japanese.saved.covered", { time })
    })
}
