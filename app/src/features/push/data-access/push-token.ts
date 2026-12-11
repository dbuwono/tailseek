import type { PushTokenRequest } from '@tailseek/sdk'
import * as Notifications from 'expo-notifications'
import { AndroidImportance } from 'expo-notifications'

import { apiFetch } from '@/features/auth/data-access/api-fetch'

/** The channel the backend names in each message push. Android shows a push only on a channel that exists. */
export const DM_CHANNEL = 'messages'
export const SOCIAL_CHANNEL = 'waves'
const BUZZ = [0, 60, 80, 60]
/** Sign-out waits this long for the delete, so a bad connection cannot hold it. */
const FORGET_WAIT_MS = 3_000

let logged = false
/** Without Google Play services FCM fails; say so once and carry on. */
export function pushUnavailable(error: unknown) {
  if (logged) return
  logged = true
  console.warn('Push is unavailable on this phone.', error)
}

export async function deviceToken(): Promise<string | null> {
  try {
    const { data } = await Notifications.getDevicePushTokenAsync()
    return typeof data === 'string' ? data : null
  } catch (error) {
    pushUnavailable(error)
    return null
  }
}

export async function putPushToken(token: string, session: string) {
  const body: PushTokenRequest = { token }
  await apiFetch('/me/push-token', { body, method: 'PUT', token: session }).catch(() => undefined)
}

/** Delete the push token before clearing the session so notifications stop after sign-out. */
export async function forgetPushToken() {
  const token = await deviceToken()
  if (!token) return
  const body: PushTokenRequest = { token }
  const wait = new Promise((resolve) => setTimeout(resolve, FORGET_WAIT_MS))
  await Promise.race([apiFetch('/me/push-token', { body, method: 'DELETE' }).catch(() => undefined), wait])
}

/** Android sets vibration only when it makes a channel, so these replace the silent ones but keep their importance. */
async function buzzingChannel(id: string, old: string, name: string) {
  const silent = await Notifications.getNotificationChannelAsync(old)
  await Notifications.setNotificationChannelAsync(id, {
    importance: silent?.importance ?? AndroidImportance.HIGH,
    name,
    vibrationPattern: BUZZ,
  })
  if (silent) await Notifications.deleteNotificationChannelAsync(old)
}

export async function preparePush() {
  try {
    await buzzingChannel(DM_CHANNEL, 'dm', 'Messages')
    await buzzingChannel(SOCIAL_CHANNEL, 'social', 'Waves and handshakes')
    const { canAskAgain, granted } = await Notifications.getPermissionsAsync()
    if (!granted && canAskAgain) await Notifications.requestPermissionsAsync()
  } catch (error) {
    pushUnavailable(error)
  }
}
