import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { View } from 'react-native'

import { forgetPicked, useSession } from '@/features/auth/data-access/session-provider'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelMenu, PixelMenuRow } from '@/features/pixel/ui/pixel-menu'
import { PixelSheet } from '@/features/pixel/ui/pixel-sheet'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'
import { deleteDone } from '@/features/safety/util/safety'

/** The Delete account row opens a confirm dialog; DELETE there signs out and drops every cached answer. */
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
    <>
      <PixelMenu>
        <PixelMenuRow danger label="Delete account" onPress={() => setConfirming(true)} />
      </PixelMenu>
      {confirming ? (
        <PixelSheet
          closeDisabled={busy}
          edge={PX.coral}
          modal
          onClose={() => {
            setConfirming(false)
            setFailed(false)
          }}
          title="DELETE ACCOUNT?"
        >
          <PixelText>Deletes everything you have here. {"Can't be undone."}</PixelText>
          <View accessibilityLiveRegion="polite">
            {failed ? (
              <PixelText style={{ color: PX.coralText }} variant="small">
                Delete failed. Try again.
              </PixelText>
            ) : null}
          </View>
          <View className="flex-row gap-2">
            <PixelButton disabled={busy} fill label="CANCEL" onPress={() => setConfirming(false)} variant="secondary" />
            <PixelButton fill label="DELETE" loading={busy} onPress={() => void remove()} variant="danger" />
          </View>
        </PixelSheet>
      ) : null}
    </>
  )
}
