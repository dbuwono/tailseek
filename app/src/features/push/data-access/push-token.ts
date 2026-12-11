import type { PushTokenRequest } from '@tailseek/sdk'
import * as Notifications from 'expo-notifications'
import { AndroidImportance } from 'expo-notifications'

import { apiFetch } from '@/features/auth/data-access/api-fetch'

/** The `dm` channel the backend names in each push. Android shows a push only on a channel that exists. */
export const DM_CHANNEL = 'dm'
/** The `social` channel of wave and handshake pushes. */
export const SOCIAL_CHANNEL = 'social'
/** Sign-out waits this long for the delete, so a bad connection cannot hold it. */
const FORGET_WAIT_MS = 3_000

let logged = false
/** Without Google Play services FCM fails; say so once and carry on. */
export function pushUnavailable(error: unknown) {
  if (logged) return
  logged = true
  console.warn('Push is unavailable on this phone.', error)
}

/** The native FCM token of this phone, or null when FCM cannot give one. */
export async function deviceToken(): Promise<string | null> {
  try {
    const { data } = await Notifications.getDevicePushTokenAsync()
    return typeof data === 'string' ? data : null
  } catch (error) {
    pushUnavailable(error)
    return null
  }
}

/** Sends the token to the backend for the signed-in profile. A failure waits for the next start or refresh. */
export async function putPushToken(token: string, session: string) {
  const body: PushTokenRequest = { token }
  await apiFetch('/me/push-token', { body, method: 'PUT', token: session }).catch(() => undefined)
}

/** Deletes this phone's token. It needs no session: call it before the session is cleared. Never throws. */
export async function forgetPushToken() {
  const token = await deviceToken()
  if (!token) return
  const body: PushTokenRequest = { token }
  const wait = new Promise((resolve) => setTimeout(resolve, FORGET_WAIT_MS))
  await Promise.race([apiFetch('/me/push-token', { body, method: 'DELETE' }).catch(() => undefined), wait])
}

/** Creates the `dm` and `social` channels and asks for the notification permission (the system dialog, Android 13+). */
export async function preparePush() {
  try {
    await Notifications.setNotificationChannelAsync(DM_CHANNEL, {
      importance: AndroidImportance.HIGH,
      name: 'Messages',
    })
    await Notifications.setNotificationChannelAsync(SOCIAL_CHANNEL, {
      importance: AndroidImportance.HIGH,
      name: 'Waves and handshakes',
    })
    const { canAskAgain, granted } = await Notifications.getPermissionsAsync()
    if (!granted && canAskAgain) await Notifications.requestPermissionsAsync()
  } catch (error) {
    pushUnavailable(error)
  }
}
