const SECONDS_PER_MINUTE = 60

export function formatTime(seconds: number): string {
  const whole = Math.floor(seconds)
  const rest = String(whole % SECONDS_PER_MINUTE).padStart(2, "0")
  return `${Math.floor(whole / SECONDS_PER_MINUTE)}:${rest}`
}

/** 95 → "1 分 35 秒" */
export function formatLength(seconds: number): string {
  const whole = Math.round(seconds)
  const minutes = Math.floor(whole / SECONDS_PER_MINUTE)
  const rest = whole % SECONDS_PER_MINUTE
  if (minutes === 0) return `${rest} 秒`
  return rest === 0 ? `${minutes} 分` : `${minutes} 分 ${rest} 秒`
}
