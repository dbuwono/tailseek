import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { View } from 'react-native'

import { forgetPicked, useSession } from '@/features/auth/data-access/session-provider'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelLink } from '@/features/pixel/ui/pixel-link'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'
import { deleteDone } from '@/features/safety/util/safety'

/** DELETE ACCOUNT with a confirm step and a second DELETE press; then sign out and drop every cached answer. */
export function DeleteAccount() {
  const client = useQueryClient()
  const { authFetch, session, setDeleting, signOut } = useSession()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const remove = async () => {
    setBusy(true)
    setFailed(false)
    const address = session?.address
    setDeleting(true)
    let error: unknown = null
    try {
      await authFetch('/me', { method: 'DELETE' })
    } catch (e) {
      error = e
    }
    if (!deleteDone(error)) {
      setDeleting(false)
      setFailed(true)
      setBusy(false)
      return
    }
    if (address) forgetPicked(address)
    await signOut().catch(() => undefined)
    client.clear()
    setDeleting(false)
  }

  return (
    <View className="gap-2">
      {confirming ? (
        <>
          <PixelText>Deletes everything you have here.</PixelText>
          <PixelText variant="small">{"Can't be undone."}</PixelText>
          <View className="flex-row gap-2">
            <PixelButton fill label="DELETE" loading={busy} onPress={() => void remove()} variant="danger" />
            <PixelButton disabled={busy} fill label="CANCEL" onPress={() => setConfirming(false)} variant="secondary" />
          </View>
        </>
      ) : (
        <View className="items-center">
          <PixelLink
            accessibilityRole="button"
            color={PX.coralText}
            label="Delete account"
            onPress={() => setConfirming(true)}
          />
        </View>
      )}
      <View accessibilityLiveRegion="polite">
        {failed ? <PixelText variant="small">Delete failed. Try again.</PixelText> : null}
      </View>
    </View>
  )
}
