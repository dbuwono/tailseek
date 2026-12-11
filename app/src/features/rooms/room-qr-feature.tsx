import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { Pressable, ScrollView, Share, View } from 'react-native'
import QRCode from 'react-native-qrcode-svg'

import { errorCode } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'
import { useBackOrHome } from '@/features/core/data-access/use-back-or-home'
import { PresetSheet } from '@/features/discover/ui/preset-sheet'
import { useOpenRecap } from '@/features/network/data-access/use-open-profile'
import { readHosted, removeHosted } from '@/features/rooms/data-access/hosted-store'
import { clearJoined } from '@/features/rooms/data-access/joined-store'
import { formatClosesIn } from '@/features/rooms/util/format-closes-in'
import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'
import { TsBlip } from '@/features/ui/ui/ts-blip'
import { TsButton } from '@/features/ui/ui/ts-button'
import { useTsConfirm } from '@/features/ui/ui/ts-confirm'
import { TsHeader } from '@/features/ui/ui/ts-header'
import { TsRoomPoster } from '@/features/ui/ui/ts-room-poster'
import { TsScreen } from '@/features/ui/ui/ts-screen'
import { TsState } from '@/features/ui/ui/ts-state'
import { TsTag } from '@/features/ui/ui/ts-tag'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapLight } from '@/features/ui/util/haptics'
import { TS, TS_CARD_SHADOW, TS_GUTTER } from '@/features/ui/util/ts-colors'
import { withoutDemoPrefix } from '@/features/ui/util/poster-look'

const QR_SIZE = 240
/** About 4.5 modules for a link this long (version 4–5 code at QR_SIZE); scanners need at least 4. */
const QUIET = 32

/**
 * The QR of a room you host, with share, join and end. The QR is the only way into a private room. Dark modules on a
 * white card, because scanners read inverted codes unreliably; the quiet zone is inside the white. Once the room is
 * ended, it is dropped from this phone and its recap takes the place of every screen above the tab's first one. When
 * it is not yours or already gone, the app goes back to the map instead, because a room screen under this one would
 * show a dead room.
 */
export function RoomQrFeature() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const tabBarSpace = useTabBarSpace()
  const client = useQueryClient()
  const { authFetch } = useSession()
  const [hosted] = useState(() => readHosted().find((r) => r.roomId === id))
  const [joining, setJoining] = useState(false)
  const [joinBusy, setJoinBusy] = useState(false)
  const leave = useBackOrHome()
  const [confirm, confirmSheet] = useTsConfirm()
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
      <TsScreen>
        <TsState
          actionLabel="Back"
          kind="empty"
          onAction={leave}
          text="It has closed, or this phone does not host it."
          title="Room unavailable"
        />
      </TsScreen>
    )
  }

  const confirmClose = () =>
    void confirm({ action: 'End room', body: 'It closes for everyone.', title: 'End this room?', tone: 'danger' }).then(
      (ok) => ok && close.mutate(),
    )
  const share = () => void Share.share({ message: hosted.url })
  const busy = close.isPending

  return (
    <TsScreen>
      <TsHeader onBack={leave} />
      <ScrollView
        contentContainerStyle={{ paddingBottom: 24, paddingHorizontal: TS_GUTTER, paddingTop: 12 }}
        style={{ flex: 1 }}
      >
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
          <TsRoomPoster name={hosted.name} roomId={hosted.roomId} size={56} />
          <View style={{ flex: 1, gap: 2 }}>
            <TsText
              accessibilityRole="header"
              numberOfLines={1}
              style={{ fontSize: 17, lineHeight: 22 }}
              variant="rowTitle"
            >
              {withoutDemoPrefix(hosted.name)}
            </TsText>
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
              <TsBlip />
              <TsText
                className="text-ts-text-2"
                numberOfLines={1}
                style={{ flexShrink: 1, fontSize: 14, lineHeight: 20 }}
              >
                {`Live · ${hosted.isPublic ? 'Public' : 'Private'} · ${formatClosesIn(new Date(hosted.closesAt).toISOString())}`}
              </TsText>
            </View>
          </View>
          <TsTag label="Host" tone="accent" />
        </View>
        <View
          style={{
            alignItems: 'center',
            backgroundColor: TS.surface,
            borderColor: TS.line,
            borderRadius: 24,
            borderWidth: 1,
            boxShadow: TS_CARD_SHADOW,
            marginTop: 20,
            paddingBottom: 24,
            paddingHorizontal: 16,
            paddingTop: 8,
          }}
        >
          <View accessibilityLabel="QR code to join this room" accessibilityRole="image" accessible>
            <QRCode backgroundColor="#FFFFFF" color={TS.primary} quietZone={QUIET} size={QR_SIZE} value={hosted.url} />
          </View>
          <TsText className="text-center font-inter-semibold" style={{ lineHeight: 20 }}>
            Scan to join. Inside the circle only.
          </TsText>
          <TsText className="text-center" selectable style={{ marginTop: 8 }} variant="meta">
            {hosted.url}
          </TsText>
        </View>
      </ScrollView>
      <View style={{ paddingBottom: tabBarSpace, paddingHorizontal: TS_GUTTER, paddingTop: 12 }}>
        <TsText accessibilityLiveRegion="polite" className="text-center" style={{ color: TS.down }} variant="meta">
          {close.isError ? "Couldn't end the room. Try again." : ''}
        </TsText>
        <View style={{ gap: 10, marginTop: 8 }}>
          <TsButton
            disabled={busy}
            label="Join your room"
            onPress={() => {
              tapLight()
              setJoining(true)
            }}
          />
          <TsButton disabled={busy} label="Share link" onPress={share} variant="secondary" />
          <Pressable
            accessibilityLabel={busy ? 'Ending…' : 'End room'}
            accessibilityRole="button"
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={confirmClose}
            style={({ pressed }) => ({
              alignItems: 'center',
              height: 44,
              justifyContent: 'center',
              opacity: busy ? 0.4 : pressed ? 0.6 : 1,
            })}
          >
            <TsText className="font-inter-semibold" style={{ color: TS.down }}>
              {busy ? 'Ending…' : 'End room'}
            </TsText>
          </Pressable>
        </View>
      </View>
      {joining ? (
        <PresetSheet
          onBusy={setJoinBusy}
          onClose={() => !joinBusy && setJoining(false)}
          onJoined={() => setJoining(false)}
          room={{ id: hosted.roomId, name: hosted.name }}
        />
      ) : null}
      {confirmSheet}
    </TsScreen>
  )
}
