import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useFocusEffect, useIsFocused, useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { ScrollView, View } from 'react-native'

import { errorCode } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'
import { useBackOrHome } from '@/features/core/data-access/use-back-or-home'
import { useOpenRecap } from '@/features/network/data-access/use-open-profile'
import { NightSky } from '@/features/pixel/ui/night-sky'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelSegmented } from '@/features/pixel/ui/pixel-controls'
import { PixelHeader } from '@/features/pixel/ui/pixel-header'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { GUTTER } from '@/features/pixel/util/pixel-layout'
import { PixelToastOverlay } from '@/features/pixel/ui/pixel-toast-overlay'
import { useBadgeToast, useRoomLeaderboard, useRoomQuests } from '@/features/rooms/data-access/use-room-quests'
import { usePresence } from '@/features/rooms/data-access/use-presence'
import { useRoomWaves } from '@/features/rooms/data-access/use-room-waves'
import { IncomingWave } from '@/features/rooms/ui/incoming-wave'
import { MeetingModal } from '@/features/rooms/ui/meeting-details'
import { RoomMet } from '@/features/rooms/ui/room-met'
import { metContacts } from '@/features/rooms/util/waves'
import { useRoomSocket } from '@/features/rooms/data-access/use-room-socket'
import { MemberCard } from '@/features/rooms/ui/member-card'
import { RoomRadar } from '@/features/rooms/ui/room-radar'
import { RoomQuests } from '@/features/rooms/ui/room-quests'
import { RoomStats } from '@/features/holdings/ui/room-stats'
import { clearJoined } from '@/features/rooms/data-access/joined-store'
import { useJoinedRoom } from '@/features/rooms/data-access/use-joined-room'
import { readHosted } from '@/features/rooms/data-access/hosted-store'
import { formatClosesIn } from '@/features/rooms/util/format-closes-in'
import { storyLine } from '@/features/rooms/util/story-line'

const TABS = [
  { label: 'RADAR', value: 'radar' },
  { label: 'STATS', value: 'stats' },
  { label: 'QUESTS', value: 'quests' },
] as const

const STALL_MS = 10_000

/**
 * The room you joined, live over the socket: Radar, Stats and Quests tabs. Leaving is LEAVE only. Whether you host it
 * is read again each time the screen comes back, so a room closed from the QR screen loses its SHOW QR. LEAVE goes
 * back even when the request fails (the server times members out), and drops the room only once the screen is gone,
 * so it does not flash "You left this room." while it slides away, and only when you did not join again meanwhile.
 * A socket replaced by another one shows RETRY at once. The bottom bar needs no inset: the tab bar below already
 * clears the system bar. When the room closes, the recap takes this screen's place, once the screen is in front.
 */
export function RoomFeature() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const backOrHome = useBackOrHome()
  const client = useQueryClient()
  const { authFetch } = useSession()
  const [hosted, setHosted] = useState(false)
  useFocusEffect(useCallback(() => setHosted(readHosted().some((r) => r.roomId === id)), [id]))
  const { data } = useJoinedRoom(id)
  const leave = useMutation({
    mutationFn: () => authFetch(`/rooms/${id}/leave`, { method: 'POST' }),
    onSettled: () => {
      clearJoined(id)
      const cached = client.getQueryData(['room', id])
      backOrHome()
      setTimeout(() => {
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
  const openRecap = useOpenRecap()
  const focused = useIsFocused()
  const closed = state.ended === 'closed' && leave.isIdle && focused
  useEffect(() => {
    if (closed) openRecap(id, 'replace')
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `openRecap` is new on every render
  }, [closed, id])
  const waiting = !!data && (state.loading || state.replaced)
  const stuck = stalled || state.replaced
  useEffect(() => {
    if (!waiting) return
    const timer = setTimeout(() => setStalled(true), STALL_MS)
    return () => clearTimeout(timer)
  }, [waiting, attempt])
  const [tab, setTab] = useState<'quests' | 'radar' | 'stats'>('radar')
  const top = waves.incoming[0]?.waveId
  const acceptCode = errorCode(waves.accept.error)
  let incomingError: string | null = null
  if (waves.accept.isError && waves.accept.variables === top) {
    incomingError = acceptCode === 'wave_expired' ? 'This wave expired.' : 'Could not approve. Try again.'
  } else if (waves.decline.isError && waves.decline.variables === top) {
    incomingError = 'Could not decline. Try again.'
  }

  if (waiting) {
    return (
      <NightSky>
        <PixelHeader onBack={backOrHome} title="" />
        <View className="flex-1 items-center justify-center gap-4 p-6">
          <PixelText variant="small">
            {state.replaced ? 'Room opened elsewhere.' : stalled ? "Can't reach the room." : 'Loading room…'}
          </PixelText>
          {stuck ? (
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
          <PixelButton label="BACK" onPress={backOrHome} />
        </View>
      </NightSky>
    )
  }

  const { room } = data
  return (
    <NightSky>
      <PixelHeader
        detail={storyLine(state.aggregates)}
        onBack={backOrHome}
        subtitle={formatClosesIn(room.closesAt)}
        title={room.name}
      />
      <View style={{ paddingBottom: 12, paddingHorizontal: GUTTER }}>
        <PixelSegmented onChange={setTab} options={TABS} value={tab} />
      </View>
      <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 12, paddingHorizontal: GUTTER }} style={{ flex: 1 }}>
        {tab === 'radar' ? (
          <>
            <RoomRadar ghostCount={state.aggregates.ghostCount} members={state.members} onSelect={setSelected} />
            <RoomMet contacts={metContacts(waves.waves)} />
          </>
        ) : tab === 'stats' ? (
          <RoomStats aggregates={state.aggregates} status={state.status} />
        ) : (
          <RoomQuests leaders={leaders.data?.handshakes} me={waves.me} quests={quests.data} roomName={room.name} />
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
      {badge.toast ? <PixelToastOverlay text={badge.toast.text} title={badge.toast.title} tone="success" /> : null}
    </NightSky>
  )
}
