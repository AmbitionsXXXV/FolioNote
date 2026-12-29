const SECONDS_PER_MINUTE = 60

export function formatTime(seconds: number): string {
  const whole = Math.floor(seconds)
  const rest = String(whole % SECONDS_PER_MINUTE).padStart(2, "0")
  return `${Math.floor(whole / SECONDS_PER_MINUTE)}:${rest}`
}
