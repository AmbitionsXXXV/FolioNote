export const SITE_ORIGIN = "https://oneokrock-pf.com"

export const isSupportedUrl = (url: string | undefined): boolean =>
  url?.startsWith(`${SITE_ORIGIN}/`) ?? false
