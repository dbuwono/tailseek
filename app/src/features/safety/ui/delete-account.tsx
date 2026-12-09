import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { View } from 'react-native'

import { forgetPicked, useSession } from '@/features/auth/data-access/session-provider'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelText } from '@/features/pixel/ui/pixel-text'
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
          <PixelText>
            Your profile, waves, handshakes, badges and the reports and blocks you made are deleted. Rooms you host
            close. This cannot be undone.
          </PixelText>
          <PixelButton label="DELETE" loading={busy} onPress={() => void remove()} variant="danger" />
          <PixelButton disabled={busy} label="CANCEL" onPress={() => setConfirming(false)} variant="secondary" />
        </>
      ) : (
        <PixelButton label="DELETE ACCOUNT" onPress={() => setConfirming(true)} variant="danger" />
      )}
      <View accessibilityLiveRegion="polite">
        {failed ? <PixelText variant="small">Could not delete the account. Try again.</PixelText> : null}
      </View>
    </View>
  )
}
