import { useQuery, useQueryClient } from "@tanstack/react-query"
import * as Notifications from "expo-notifications"

/**
 * The daily study reminder: one repeating local notification on this device.
 * Times are "HH:mm" in the device's own clock, matching streak.remindAt.
 */

export const DEFAULT_REMINDER_TIME = "21:00"
export const REMINDER_TIME_OPTIONS = [
  "08:00",
  "12:30",
  "19:00",
  "20:00",
  "21:00",
  "22:00"
] as const

/** One fixed id, so rescheduling replaces the reminder instead of adding one. */
const REMINDER_ID = "folio-daily-reminder"
const reminderQueryKey = ["device-prefs", "daily-reminder"] as const

export interface ReminderCopy {
  title: string
  body: string
}

const parseTime = (time: string) => {
  const [hour = 21, minute = 0] = time.split(":").map(Number)
  return { hour, minute }
}

const pad = (value: number) => String(value).padStart(2, "0")

/**
 * The reminder time when one is scheduled, otherwise null. Read from the
 * system's own schedule, so it can never disagree with what will fire.
 */
export async function loadReminderTime(): Promise<string | null> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync()
  const reminder = scheduled.find((item) => item.identifier === REMINDER_ID)
  if (!reminder) return null
  const { trigger } = reminder
  if (trigger && "hour" in trigger && "minute" in trigger) {
    return `${pad(Number(trigger.hour))}:${pad(Number(trigger.minute))}`
  }
  const time = reminder.content.data?.time
  return typeof time === "string" ? time : null
}

export type ReminderPermission = "granted" | "denied" | "undetermined"

/** Where notification permission stands, without asking. */
export async function getReminderPermission(): Promise<ReminderPermission> {
  const current = await Notifications.getPermissionsAsync()
  if (current.granted) return "granted"
  return current.canAskAgain ? "undetermined" : "denied"
}

/**
 * Ask for notification permission if it hasn't been given yet. Returns
 * whether notifications are allowed.
 */
export async function requestReminderPermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync()
  if (current.granted) return true
  const asked = await Notifications.requestPermissionsAsync()
  return asked.granted
}

/**
 * Schedule (or move) the daily notification, asking for permission first
 * when needed. Returns false when the reader declined, so the caller can
 * turn the switch back off.
 */
export async function scheduleDailyReminder(
  time: string,
  copy: ReminderCopy
): Promise<boolean> {
  if (!(await requestReminderPermission())) return false
  await Notifications.scheduleNotificationAsync({
    identifier: REMINDER_ID,
    content: { title: copy.title, body: copy.body, data: { time } },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      ...parseTime(time)
    }
  })
  return true
}

export async function cancelDailyReminder(): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(REMINDER_ID)
}

export function useReminderTime() {
  return useQuery({
    queryKey: reminderQueryKey,
    queryFn: loadReminderTime
  })
}

export function useRefreshReminderTime() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: reminderQueryKey })
}
