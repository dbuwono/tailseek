import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { Alert, Pressable, ScrollView, Share, View } from 'react-native'
import QRCode from 'react-native-qrcode-svg'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useSession } from '@/features/auth/data-access/session-provider'
import { PresetSheet } from '@/features/discover/ui/preset-sheet'
import { NightSky } from '@/features/pixel/ui/night-sky'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelIcon } from '@/features/pixel/ui/pixel-art'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'
import { clearJoined } from '@/features/rooms/data-access/joined-store'
import { readHosted, removeHosted } from '@/features/rooms/data-access/hosted-store'

const QR_SIZE = 240
/** About 4.5 modules for a link this long (version 4–5 code at QR_SIZE); scanners need at least 4. */
const QUIET = 32

/** The QR of a room you host, with share, join and close. The QR is the only way into a private room. */
export function RoomQrFeature() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const client = useQueryClient()
  const { authFetch } = useSession()
  const [hosted] = useState(() => readHosted().find((r) => r.roomId === id))
  const [joining, setJoining] = useState(false)
  const [joinBusy, setJoinBusy] = useState(false)
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/'))

  // The room is over for everyone, so a room screen under this one would show a dead room: go back to the map.
  function gone() {
    removeHosted(id)
    clearJoined(id)
    client.removeQueries({ queryKey: ['room', id] })
    void client.invalidateQueries({ queryKey: ['rooms'] })
    router.dismissTo('/')
  }

  const close = useMutation({
    mutationFn: () => authFetch(`/rooms/${id}/close`, { method: 'POST' }),
    onSuccess: gone,
    // Not yours or already gone: nothing left to close, so drop it from this phone too.
    onError: (error) => {
      const code = error instanceof Error && 'code' in error ? error.code : undefined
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
      <View className="flex-row items-center gap-3 px-4 pb-3" style={{ paddingTop: insets.top + 16 }}>
        <Pressable accessibilityLabel="Back" accessibilityRole="button" hitSlop={12} onPress={leave}>
          <PixelIcon color={PX.cream} name="back" />
        </Pressable>
        <PixelText accessibilityRole="header" className="flex-1" numberOfLines={2} variant="title">
          {hosted.name}
        </PixelText>
      </View>
      <ScrollView contentContainerStyle={{ gap: 12, padding: 16 }} style={{ flex: 1 }}>
        <PixelPanel>
          <View
            accessibilityLabel="QR code to join this room"
            accessibilityRole="image"
            accessible
            className="items-center gap-3 p-4"
            style={{ backgroundColor: PX.sunk }}
          >
            {/* Dark modules on a white square: scanners read inverted codes unreliably. The quiet zone is inside the white. */}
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
      <View style={{ gap: 8, padding: 12 }}>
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
