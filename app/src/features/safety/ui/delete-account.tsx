import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { View } from 'react-native'

import { forgetPicked, useSession } from '@/features/auth/data-access/session-provider'
import { DangerButton } from '@/features/safety/ui/danger-button'
import { deleteDone } from '@/features/safety/util/safety'
import { TsButton } from '@/features/ui/ui/ts-button'
import { TsIconExtra } from '@/features/ui/ui/ts-icon-extra'
import { TsRow } from '@/features/ui/ui/ts-row'
import { TsSheet } from '@/features/ui/ui/ts-sheet'
import { TsText } from '@/features/ui/ui/ts-text'
import { TS } from '@/features/ui/util/ts-colors'

/** The Delete account row opens a confirm sheet; Delete there signs out and drops every cached answer. */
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
      <TsRow
        danger
        last
        leading={<TsIconExtra color={TS.down} name="trash" />}
        onPress={() => setConfirming(true)}
        subtitle="Deletes everything. Can't be undone."
        title="Delete account"
      />
      {confirming ? (
        <TsSheet
          closeDisabled={busy}
          modal
          onClose={() => {
            setConfirming(false)
            setFailed(false)
          }}
          title="Delete account?"
        >
          <TsText>Deletes everything you have here. {"Can't be undone."}</TsText>
          <View accessibilityLiveRegion="polite">
            {failed ? (
              <TsText style={{ color: TS.down }} variant="meta">
                Delete failed. Try again.
              </TsText>
            ) : null}
          </View>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <TsButton disabled={busy} label="Cancel" onPress={() => setConfirming(false)} variant="secondary" />
            </View>
            <View style={{ flex: 1 }}>
              <DangerButton busy={busy} busyLabel="Deleting…" label="Delete" onPress={() => void remove()} />
            </View>
          </View>
        </TsSheet>
      ) : null}
    </>
  )
}
