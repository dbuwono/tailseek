import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useSession } from '@/features/auth/data-access/session-provider'
import { NightSky } from '@/features/pixel/ui/night-sky'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelSegmented } from '@/features/pixel/ui/pixel-controls'
import { PixelHeader } from '@/features/pixel/ui/pixel-header'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { GUTTER } from '@/features/pixel/util/pixel-layout'
import { PixelToast } from '@/features/pixel/ui/pixel-toast'
import { useBadgeToast, useRoomLeaderboard, useRoomQuests } from '@/features/rooms/data-access/use-room-quests'
import { usePresence } from '@/features/rooms/data-access/use-presence'
import { useRoomWaves } from '@/features/rooms/data-access/use-room-waves'
import { IncomingWave } from '@/features/rooms/ui/incoming-wave'
import { MeetingModal } from '@/features/rooms/ui/meeting-details'
import { RoomMet } from '@/features/rooms/ui/room-met'
import { metContacts } from '@/features/rooms/util/waves'
import { ApiError } from '@/features/auth/data-access/api-fetch'
import { useRoomSocket } from '@/features/rooms/data-access/use-room-socket'
import { MemberCard } from '@/features/rooms/ui/member-card'
import { RoomRadar } from '@/features/rooms/ui/room-radar'
import { RoomQuests } from '@/features/rooms/ui/room-quests'
import { RoomStats } from '@/features/rooms/ui/room-stats'
import { clearJoined } from '@/features/rooms/data-access/joined-store'
import { useJoinedRoom } from '@/features/rooms/data-access/use-joined-room'
import { readHosted } from '@/features/rooms/data-access/hosted-store'
import { formatClosesIn } from '@/features/rooms/format-closes-in'

const TABS = [
  { label: 'RADAR', value: 'radar' },
  { label: 'STATS', value: 'stats' },
  { label: 'QUESTS', value: 'quests' },
] as const

const STALL_MS = 10_000

/** The room you joined, live over the socket: a Radar tab and a Stats tab. Leaving is LEAVE only. */
export function RoomFeature() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const client = useQueryClient()
  const { authFetch } = useSession()
  // Read again each time this screen comes back, so a room closed from the QR screen loses its SHOW QR.
  const [hosted, setHosted] = useState(false)
  useFocusEffect(useCallback(() => setHosted(readHosted().some((r) => r.roomId === id)), [id]))
  const { data } = useJoinedRoom(id)
  // If leave fails, still go back: the server times members out.
  const leave = useMutation({
    mutationFn: () => authFetch(`/rooms/${id}/leave`, { method: 'POST' }),
    onSettled: () => {
      clearJoined(id)
      const cached = client.getQueryData(['room', id])
      router.back()
      // After the screen is gone, so it does not flash "You left this room." while it slides away.
      setTimeout(() => {
        // Not if you joined again meanwhile: that is a newer room.
        if (client.getQueryData(['room', id]) === cached) client.removeQueries({ queryKey: ['room', id] })
        void client.invalidateQueries({ queryKey: ['rooms'] })
      }, 600)
    },
  })

  usePresence()
  const [attempt, setAttempt] = useState(0)
  const [stalled, setStalled] = useState(false)
  const badge = useBadgeToast(id)
  const { room: state } = useRoomSocket(id, badge.onQuest, attempt)
  const quests = useRoomQuests(id, state.status)
  const leaders = useRoomLeaderboard(id, state.status)
  const waves = useRoomWaves(id, state.status)
  const [selected, setSelected] = useState<string | null>(null)
  const { seed, setBlocked } = badge
  const covered = selected !== null || waves.meeting !== null
  useEffect(() => setBlocked(covered), [covered, setBlocked])
  useEffect(() => seed(quests.data), [quests.data, seed])
  const restored = state.ended === 'restored' && leave.isIdle
  useEffect(() => {
    if (restored) router.replace({ params: { notice: 'restored' }, pathname: '/' })
  }, [restored, router])
  const waiting = !!data && state.loading
  useEffect(() => {
    if (!waiting) return
    const timer = setTimeout(() => setStalled(true), STALL_MS)
    return () => clearTimeout(timer)
  }, [waiting, attempt])
  const [tab, setTab] = useState<'quests' | 'radar' | 'stats'>('radar')
  const top = waves.incoming[0]?.waveId
  const acceptCode = waves.accept.error instanceof ApiError ? waves.accept.error.code : undefined
  let incomingError: string | null = null
  if (waves.accept.isError && waves.accept.variables === top) {
    incomingError = acceptCode === 'wave_expired' ? 'This wave expired.' : 'Could not approve. Try again.'
  } else if (waves.decline.isError && waves.decline.variables === top) {
    incomingError = 'Could not decline. Try again.'
  }

  if (waiting) {
    return (
      <NightSky>
        <PixelHeader onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} title="" />
        <View className="flex-1 items-center justify-center gap-4 p-6">
          <PixelText variant="small">{stalled ? "Can't reach the room." : 'Loading room…'}</PixelText>
          {stalled ? (
            <>
              <PixelButton
                label="RETRY"
                onPress={() => {
                  setStalled(false)
                  setAttempt((n) => n + 1)
                }}
              />
              <PixelButton label="BACK TO MAP" onPress={() => router.replace('/')} variant="secondary" />
            </>
          ) : null}
        </View>
      </NightSky>
    )
  }

  if (!data) {
    return (
      <NightSky>
        <View className="flex-1 items-center justify-center gap-4 p-6">
          <PixelText accessibilityRole="header" variant="title">
            {state.ended === 'closed'
              ? 'Room closed.'
              : state.ended === 'outside'
                ? 'You went outside.'
                : 'Not in this room.'}
          </PixelText>
          <PixelButton label="BACK" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        </View>
      </NightSky>
    )
  }

  const { room } = data
  return (
    <NightSky>
      <PixelHeader onBack={() => router.back()} subtitle={formatClosesIn(room.closesAt)} title={room.name} />
      <View style={{ paddingBottom: 12, paddingHorizontal: GUTTER }}>
        <PixelSegmented onChange={setTab} options={TABS} value={tab} />
      </View>
      <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 12, paddingHorizontal: GUTTER }} style={{ flex: 1 }}>
        {tab === 'radar' ? (
          <>
            <RoomRadar
              ghostCount={state.aggregates.ghostCount}
              members={state.members}
              onSelect={setSelected}
              pins={state.pins}
              room={room}
            />
            <RoomMet contacts={metContacts(waves.waves)} />
          </>
        ) : tab === 'stats' ? (
          <RoomStats aggregates={state.aggregates} status={state.status} />
        ) : (
          <RoomQuests leaders={leaders.data?.handshakes} me={waves.me} quests={quests.data} />
        )}
      </ScrollView>
      {selected ? (
        <MemberCard
          address={selected}
          cached={state.members.find((m) => m.address === selected)}
          onClose={() => setSelected(null)}
          roomId={id}
          waves={waves}
        />
      ) : null}
      {waves.meeting ? <MeetingModal meeting={waves.meeting} onClose={waves.dismissMeeting} /> : null}
      {/* The tab bar below already keeps clear of the system bar, so only a margin is needed here. */}
      <View style={{ gap: 8, paddingHorizontal: GUTTER, paddingVertical: 12 }}>
        <IncomingWave
          busy={waves.accept.isPending || waves.decline.isPending}
          error={incomingError}
          members={state.members}
          onAccept={(waveId) => waves.accept.mutate(waveId)}
          onDecline={(waveId) => waves.decline.mutate(waveId)}
          waves={waves.incoming}
        />
        <View className="flex-row items-center justify-end gap-2">
          {hosted ? (
            <PixelButton
              fill
              label="SHOW QR"
              onPress={() => router.push({ params: { id }, pathname: '/room-qr/[id]' })}
              variant="secondary"
            />
          ) : null}
          <PixelButton
            disabled={leave.isPending}
            label="LEAVE"
            onPress={() => leave.mutate()}
            size="sm"
            variant="ghost"
          />
        </View>
      </View>
      {badge.toast ? (
        <View
          pointerEvents="none"
          style={{ left: GUTTER, position: 'absolute', right: GUTTER, top: insets.top + 64, zIndex: 10 }}
        >
          <PixelToast text={badge.toast.text} title={badge.toast.title} tone="success" />
        </View>
      ) : null}
    </NightSky>
  )
}
