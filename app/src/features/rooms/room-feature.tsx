import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useFocusEffect, useIsFocused, useLocalSearchParams, useRouter } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { ScrollView, View } from 'react-native'

import { errorCode } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'
import { useMyHoldings } from '@/features/auth/data-access/use-my-holdings'
import { useBackOrHome } from '@/features/core/data-access/use-back-or-home'
import { RoomStats } from '@/features/holdings/ui/room-stats'
import { useOpenRecap } from '@/features/network/data-access/use-open-profile'
import { readHosted } from '@/features/rooms/data-access/hosted-store'
import { clearJoined } from '@/features/rooms/data-access/joined-store'
import { useAddDemoCrew, useDemoCrewOn } from '@/features/rooms/data-access/use-demo-crew'
import { useJoinedRoom } from '@/features/rooms/data-access/use-joined-room'
import { usePresence } from '@/features/rooms/data-access/use-presence'
import { useRoomLogos } from '@/features/rooms/data-access/use-room-logos'
import { useBadgeToast, useRoomLeaderboard, useRoomQuests } from '@/features/rooms/data-access/use-room-quests'
import { useRoomSocket } from '@/features/rooms/data-access/use-room-socket'
import { useRoomWaves } from '@/features/rooms/data-access/use-room-waves'
import { IncomingWave } from '@/features/rooms/ui/incoming-wave'
import { MeetingModal } from '@/features/rooms/ui/meeting-details'
import { MemberCard } from '@/features/rooms/ui/member-card'
import { RoomIdentity } from '@/features/rooms/ui/room-identity'
import { RoomMet } from '@/features/rooms/ui/room-met'
import { RoomPeople } from '@/features/rooms/ui/room-people'
import { RoomQuests } from '@/features/rooms/ui/room-quests'
import { RoomTabs } from '@/features/rooms/ui/room-tabs'
import { canAddDemoCrew } from '@/features/rooms/util/demo-crew'
import { formatClosesIn } from '@/features/rooms/util/format-closes-in'
import { hereLine } from '@/features/rooms/util/member-line'
import { memberName } from '@/features/rooms/util/member-name'
import { storyLine } from '@/features/rooms/util/story-line'
import { metContacts } from '@/features/rooms/util/waves'
import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'
import { TsAvatar } from '@/features/ui/ui/ts-avatar'
import { TsButton } from '@/features/ui/ui/ts-button'
import { useTsConfirm } from '@/features/ui/ui/ts-confirm'
import { TsHeader } from '@/features/ui/ui/ts-header'
import { TsIcon } from '@/features/ui/ui/ts-icon'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsRow } from '@/features/ui/ui/ts-row'
import { TsScreen } from '@/features/ui/ui/ts-screen'
import { TsBone, TsSkeleton, TsSkeletonRows } from '@/features/ui/ui/ts-skeleton'
import { TsText } from '@/features/ui/ui/ts-text'
import { TsToast } from '@/features/ui/ui/ts-toast'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'
import { withoutDemoPrefix } from '@/features/ui/util/poster-look'

const TABS = [
  { label: 'People', value: 'people' },
  { label: 'Bag', value: 'stats' },
  { label: 'Quests', value: 'quests' },
] as const

const STALL_MS = 10_000
/** The room the incoming-wave card takes over the bottom of the list. */
const WAVE_CARD = 148

function RoomSkeleton() {
  return (
    <TsSkeleton label="Loading room">
      <View
        style={{
          alignItems: 'center',
          flexDirection: 'row',
          gap: 14,
          paddingHorizontal: TS_GUTTER,
          paddingVertical: 8,
        }}
      >
        <TsBone radius={14} size={64} />
        <View style={{ flex: 1 }}>
          <TsBone line={28} width="62%" />
          <TsBone line={20} width="48%" />
        </View>
      </View>
      <TsBone height={40} radius={12} style={{ marginHorizontal: TS_GUTTER, marginVertical: 12 }} />
      <TsSkeletonRows count={4} leading={44} />
    </TsSkeleton>
  )
}

type TopButtonProps = { disabled?: boolean; icon?: 'scan'; label: string; onPress: () => void }

/** A 36 dp text pill in the top bar (Show QR); its tap area is 44 dp. */
function TopButton({ disabled, icon, label, onPress }: TopButtonProps) {
  return (
    <TsPressScale
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      hitSlop={{ bottom: 4, top: 4 }}
      onPress={onPress}
      style={{
        alignItems: 'center',
        backgroundColor: TS.fill,
        borderRadius: 18,
        flexDirection: 'row',
        gap: 6,
        height: 36,
        opacity: disabled ? 0.4 : 1,
        paddingHorizontal: 14,
      }}
    >
      {icon ? <TsIcon name={icon} size={18} /> : null}
      <TsText className="font-inter-medium" style={{ fontSize: 14 }}>
        {label}
      </TsText>
    </TsPressScale>
  )
}

/**
 * The room you joined, live over the socket: People, Bag and Quests tabs. Leave room is the last row under every tab and asks first. Whether you host it
 * is read again each time the screen comes back, so a room closed from the QR screen loses its Show QR. Leave goes
 * back even when the request fails (the server times members out), and drops the room only once the screen is gone,
 * so it does not flash "You left this room." while it slides away, and only when you did not join again meanwhile.
 * A socket replaced by another one shows Retry at once. An incoming wave floats over the bottom of the list. The host
 * can add a demo crew while the server has it on and none is in the room. When the room closes, the recap takes this
 * screen's place, once the screen is in front.
 */
export function RoomFeature() {
  const { id, card } = useLocalSearchParams<{ id: string; card?: string }>()
  const router = useRouter()
  const tabBarSpace = useTabBarSpace()
  const backOrHome = useBackOrHome()
  const [confirm, confirmSheet] = useTsConfirm()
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
  const [selected, setSelected] = useState<string | null>(card ?? null)
  // A tapped wave push opens the room on the sender's card, also when the room is already on screen.
  const [cardParam, setCardParam] = useState(card)
  if (card !== cardParam) {
    setCardParam(card)
    if (card) setSelected(card)
  }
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
  const [tab, setTab] = useState<'people' | 'quests' | 'stats'>('people')
  const bagLogos = useRoomLogos(id, tab === 'stats' ? state.aggregates.sharedBag.map((t) => t.token) : [])
  const mine = useMyHoldings({ staleTime: 60_000 }).data?.holdings
  const demoCrewOn = useDemoCrewOn()
  const crew = useAddDemoCrew(id)
  const top = waves.incoming[0]?.waveId
  const acceptCode = errorCode(waves.accept.error)
  let incomingError: string | null = null
  if (waves.accept.isError && waves.accept.variables === top) {
    incomingError = acceptCode === 'wave_expired' ? 'This wave expired.' : 'Could not approve. Try again.'
  } else if (waves.decline.isError && waves.decline.variables === top) {
    incomingError = 'Could not decline. Try again.'
  }

  if (waiting && !stuck) {
    return (
      <TsScreen>
        <TsHeader onBack={backOrHome} />
        <RoomSkeleton />
      </TsScreen>
    )
  }

  if (waiting) {
    return (
      <TsScreen>
        <TsHeader onBack={backOrHome} />
        <View
          accessibilityLiveRegion="polite"
          style={{ alignItems: 'center', flex: 1, gap: 12, justifyContent: 'center', padding: 32 }}
        >
          <TsText className="text-center text-ts-text-2">
            {state.replaced ? 'Room opened elsewhere.' : "Can't reach the room."}
          </TsText>
          <TsButton
            label="Retry"
            onPress={() => {
              setStalled(false)
              setAttempt((n) => n + 1)
            }}
            small
          />
          <TsButton label="Back to map" onPress={() => router.replace('/')} small variant="secondary" />
        </View>
      </TsScreen>
    )
  }

  if (!data) {
    return (
      <TsScreen>
        <View style={{ alignItems: 'center', flex: 1, gap: 16, justifyContent: 'center', padding: 32 }}>
          <TsText accessibilityRole="header" className="text-center" variant="heading">
            {state.ended === 'closed'
              ? 'Room closed.'
              : state.ended === 'outside'
                ? 'You went outside.'
                : 'Not in this room.'}
          </TsText>
          <TsButton label="Back" onPress={backOrHome} small variant="secondary" />
        </View>
      </TsScreen>
    )
  }

  const { room } = data
  const confirmLeave = () =>
    void confirm({
      action: 'Leave',
      body: 'You can walk back in while it is open.',
      title: 'Leave this room?',
    }).then((ok) => ok && leave.mutate())
  const { aggregates, members } = state
  const open = state.status === 'open'
  // The room carries no demo flag: a seeded room is known by its "DEMO ·" prefix, shown as a line instead.
  const title = withoutDemoPrefix(room.name)
  return (
    <TsScreen>
      <TsHeader
        onBack={backOrHome}
        right={
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {hosted ? (
              <TopButton
                icon="scan"
                label="Show QR"
                onPress={() => router.push({ params: { id }, pathname: '/room-qr/[id]' })}
              />
            ) : null}
          </View>
        }
      />
      <RoomIdentity
        description={room.description}
        lines={[
          `${title !== room.name ? 'Demo · ' : ''}${open ? 'Live · ' : ''}${aggregates.memberCount} here · ${formatClosesIn(room.closesAt)}`,
          storyLine(aggregates),
        ]}
        live={open}
        name={title}
        roomId={room.id}
      />
      {members.length > 0 ? (
        <View
          style={{ alignItems: 'center', flexDirection: 'row', gap: 8, paddingBottom: 4, paddingHorizontal: TS_GUTTER }}
        >
          <View style={{ flexDirection: 'row' }}>
            {members.slice(0, 4).map((m, i) => (
              <View key={m.address} style={{ marginLeft: i === 0 ? 0 : -8 }}>
                <TsAvatar address={m.address} demo={m.demo} ring={TS.bg} size={24} />
              </View>
            ))}
          </View>
          <TsText numberOfLines={1} style={{ flex: 1 }} variant="meta">
            {hereLine(members.map(memberName))}
          </TsText>
        </View>
      ) : null}
      <RoomTabs accessibilityLabel="Room" onChange={setTab} options={TABS} value={tab} />
      {/* The list runs to the bottom of the screen, behind the tab bar. The wave card floats over it, just above the bar. */}
      <View style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={{ paddingBottom: tabBarSpace + (waves.incoming.length > 0 ? WAVE_CARD : 0) }}
          style={{ flex: 1 }}
        >
          {tab === 'people' ? (
            <>
              <RoomPeople
                crew={{
                  added: crew.isSuccess,
                  busy: crew.isPending,
                  canAdd: canAddDemoCrew({
                    added: crew.isSuccess,
                    hosted,
                    members,
                    on: demoCrewOn,
                    status: state.status,
                  }),
                  failed: crew.isError,
                  onAdd: () => crew.mutate(),
                }}
                ghostCount={aggregates.ghostCount}
                hosted={hosted}
                memberCount={aggregates.memberCount}
                members={members}
                onSelect={setSelected}
                roomId={room.id}
                waves={waves}
              />
              <RoomMet contacts={metContacts(waves.waves)} members={members} onSelect={setSelected} />
            </>
          ) : tab === 'stats' ? (
            <RoomStats aggregates={aggregates} logos={bagLogos} status={state.status} />
          ) : (
            <RoomQuests
              leaders={leaders.data?.handshakes}
              me={waves.me}
              onSelect={setSelected}
              quests={quests.data}
              roomName={room.name}
            />
          )}
          <View style={{ borderTopColor: TS.line, borderTopWidth: 1, marginTop: 16 }}>
            <TsRow danger disabled={leave.isPending} last onPress={confirmLeave} title="Leave room" />
          </View>
        </ScrollView>
        <IncomingWave
          busy={waves.accept.isPending || waves.decline.isPending}
          error={incomingError}
          members={members}
          mine={mine}
          onAccept={(waveId) => waves.accept.mutate(waveId)}
          onDecline={(waveId) => waves.decline.mutate(waveId)}
          waves={waves.incoming}
        />
      </View>
      {selected ? (
        <MemberCard
          address={selected}
          cached={members.find((m) => m.address === selected)}
          onClose={() => setSelected(null)}
          roomId={id}
          roomName={room.name}
          waves={waves}
        />
      ) : null}
      {waves.meeting ? (
        <MeetingModal meeting={waves.meeting} onClose={waves.dismissMeeting} roomName={room.name} />
      ) : null}
      {badge.toast ? <TsToast text={badge.toast.text} title={badge.toast.title} tone="success" /> : null}
      {confirmSheet}
    </TsScreen>
  )
}
