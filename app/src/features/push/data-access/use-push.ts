import * as Notifications from 'expo-notifications'
import { useRouter, usePathname } from 'expo-router'
import { useEffect } from 'react'

import { useSession } from '@/features/auth/data-access/session-provider'
import { deviceToken, preparePush, pushUnavailable, putPushToken } from '@/features/push/data-access/push-token'
import { openThreadPeer, pushPath, showsBanner } from '@/features/push/util/push-data'

let openPeer: string | null = null

/** In the foreground a push for the open thread stays quiet; every other push shows as it would in the background. */
Notifications.setNotificationHandler({
  handleNotification: async ({ request }) => {
    const show = showsBanner(request.content.data, openPeer)
    return { shouldPlaySound: show, shouldSetBadge: false, shouldShowBanner: show, shouldShowList: show }
  },
})

/**
 * Once signed in and past the token picker: asks for the permission, then sends the FCM token now and again whenever FCM gives a new one. Sign-out
 * deletes it in `useSession`, before the session is cleared.
 */
export function usePushToken(ready: boolean) {
  const token = useSession().token
  useEffect(() => {
    if (!token || !ready) return
    let live = true
    const send = (fcm: string | null) => {
      if (live && fcm) void putPushToken(fcm, token)
    }
    void preparePush().then(deviceToken).then(send)
    let sub: { remove: () => void } | undefined
    try {
      sub = Notifications.addPushTokenListener((next) => send(typeof next.data === 'string' ? next.data : null))
    } catch (error) {
      pushUnavailable(error)
    }
    return () => {
      live = false
      sub?.remove()
    }
  }, [token, ready])
}

/** Opens the screen of a tapped push (thread, room or profile): a cold start reads the last response, a warm one comes from the listener. */
export function usePushTap(ready: boolean) {
  const router = useRouter()
  const pathname = usePathname()
  useEffect(() => {
    openPeer = openThreadPeer(pathname)
  }, [pathname])
  useEffect(() => {
    if (!ready) return
    const open = (response: Notifications.NotificationResponse | null) => {
      const path = pushPath(response?.notification.request.content.data)
      if (!path) return
      Notifications.clearLastNotificationResponse()
      router.push(path)
    }
    try {
      open(Notifications.getLastNotificationResponse())
      const sub = Notifications.addNotificationResponseReceivedListener(open)
      return () => sub.remove()
    } catch (error) {
      pushUnavailable(error)
    }
  }, [ready, router])
}
