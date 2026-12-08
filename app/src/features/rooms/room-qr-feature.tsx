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
import { readHosted, removeHosted } from '@/features/rooms/data-access/hosted-store'

const QR_SIZE = 240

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

  const close = useMutation({
    mutationFn: () => authFetch(`/rooms/${id}/close`, { method: 'POST' }),
    onSuccess: () => {
      removeHosted(id)
      void client.invalidateQueries({ queryKey: ['rooms'] })
      leave()
    },
  })

  if (!hosted) {
    return (
      <NightSky>
        <View className="flex-1 items-center justify-center gap-4 p-6">
          <PixelText accessibilityRole="header" className="text-center" variant="title">
            This room is not yours or has closed.
          </PixelText>
          <PixelButton label="BACK" onPress={leave} />
        </View>
      </NightSky>
    )
  }

  const confirmClose = () =>
    Alert.alert('Close this room for everyone?', undefined, [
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
            className="items-center gap-3 p-4"
            style={{ backgroundColor: PX.sunk }}
          >
            {/* White modules on the dark panel; the quiet zone keeps it scannable. */}
            <QRCode backgroundColor={PX.sunk} color="#FFFFFF" quietZone={12} size={QR_SIZE} value={hosted.url} />
            <PixelText className="text-center" style={{ color: PX.dim }} variant="small">
              {hosted.url}
            </PixelText>
          </View>
        </PixelPanel>
        <PixelText className="text-center" variant="small">
          Scan to join. Works only for people standing inside the circle.
        </PixelText>
        {close.isError ? (
          <PixelText accessibilityLiveRegion="polite" style={{ color: PX.coral }} variant="small">
            Could not close the room. Try again.
          </PixelText>
        ) : null}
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
