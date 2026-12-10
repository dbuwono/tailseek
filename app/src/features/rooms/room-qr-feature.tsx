import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { Alert, ScrollView, Share, View } from 'react-native'
import QRCode from 'react-native-qrcode-svg'

import { errorCode } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'
import { useBackOrHome } from '@/features/core/data-access/use-back-or-home'
import { useOpenRecap } from '@/features/network/data-access/use-open-profile'
import { PresetSheet } from '@/features/discover/ui/preset-sheet'
import { NightSky } from '@/features/pixel/ui/night-sky'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelHeader } from '@/features/pixel/ui/pixel-header'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'
import { GUTTER } from '@/features/pixel/util/pixel-layout'
import { clearJoined } from '@/features/rooms/data-access/joined-store'
import { readHosted, removeHosted } from '@/features/rooms/data-access/hosted-store'

const QR_SIZE = 240
/** About 4.5 modules for a link this long (version 4–5 code at QR_SIZE); scanners need at least 4. */
const QUIET = 32

/**
 * The QR of a room you host, with share, join and close. The QR is the only way into a private room. Dark modules on a
 * white square, because scanners read inverted codes unreliably; the quiet zone is inside the white. Once the room is
 * closed, it is dropped from this phone and its recap takes the place of every screen above the tab's first one. When
 * it is not yours or already gone, the app goes back to the map instead, because a room screen under this one would
 * show a dead room.
 */
export function RoomQrFeature() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const client = useQueryClient()
  const { authFetch } = useSession()
  const [hosted] = useState(() => readHosted().find((r) => r.roomId === id))
  const [joining, setJoining] = useState(false)
  const [joinBusy, setJoinBusy] = useState(false)
  const leave = useBackOrHome()
  const openRecap = useOpenRecap()

  function forget() {
    removeHosted(id)
    clearJoined(id)
    client.removeQueries({ queryKey: ['room', id] })
    void client.invalidateQueries({ queryKey: ['rooms'] })
  }
  function gone() {
    forget()
    router.dismissTo('/')
  }
  /** Back from the recap goes to the tab's first screen, not to the closed room. */
  function closed() {
    forget()
    const stacked = router.canDismiss()
    if (stacked) router.dismissAll()
    openRecap(id, stacked ? 'push' : 'replace')
  }

  const close = useMutation({
    mutationFn: () => authFetch(`/rooms/${id}/close`, { method: 'POST' }),
    onSuccess: closed,
    onError: (error) => {
      const code = errorCode(error)
      if (code === 'forbidden' || code === 'not_found') gone()
    },
  })

  if (!hosted) {
    return (
      <NightSky>
        <View className="flex-1 items-center justify-center gap-4 p-6">
          <PixelText accessibilityRole="header" className="text-center" variant="title">
            Room unavailable.
          </PixelText>
          <PixelButton label="BACK" onPress={leave} />
        </View>
      </NightSky>
    )
  }

  const confirmClose = () =>
    Alert.alert('Close this room?', 'Closes it for everyone.', [
      { style: 'cancel', text: 'Cancel' },
      { onPress: () => close.mutate(), style: 'destructive', text: 'Close' },
    ])

  return (
    <NightSky>
      <PixelHeader onBack={leave} title={hosted.name} />
      <ScrollView contentContainerStyle={{ gap: 12, padding: GUTTER }} style={{ flex: 1 }}>
        <PixelPanel>
          <View
            accessibilityLabel="QR code to join this room"
            accessibilityRole="image"
            accessible
            className="items-center gap-3 p-4"
            style={{ backgroundColor: PX.sunk }}
          >
            <QRCode backgroundColor="#FFFFFF" color="#000000" quietZone={QUIET} size={QR_SIZE} value={hosted.url} />
            <PixelText className="text-center" style={{ color: PX.dim }} variant="small">
              {hosted.url}
            </PixelText>
          </View>
        </PixelPanel>
        <PixelText className="text-center" variant="small">
          Scan to join. Inside the circle only.
        </PixelText>
        <PixelText accessibilityLiveRegion="polite" style={{ color: PX.coral }} variant="small">
          {close.isError ? "Couldn't close. Try again." : ''}
        </PixelText>
      </ScrollView>
      <View style={{ gap: 8, paddingHorizontal: GUTTER, paddingVertical: 12 }}>
        <PixelButton disabled={close.isPending} label="JOIN YOUR ROOM" onPress={() => setJoining(true)} />
        <PixelButton
          disabled={close.isPending}
          label="SHARE LINK"
          onPress={() => void Share.share({ message: hosted.url })}
          variant="secondary"
        />
        <PixelButton
          disabled={close.isPending}
          label={close.isPending ? 'CLOSING…' : 'CLOSE ROOM'}
          onPress={confirmClose}
          variant="danger"
        />
      </View>
      {joining ? (
        <PresetSheet
          onBusy={setJoinBusy}
          onClose={() => !joinBusy && setJoining(false)}
          onJoined={() => setJoining(false)}
          room={{ id: hosted.roomId, name: hosted.name }}
        />
      ) : null}
    </NightSky>
  )
}
