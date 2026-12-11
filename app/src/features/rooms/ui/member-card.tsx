import type { MemberView, VisibleMember } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Animated, Pressable, View } from 'react-native'

import { ApiError } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'
import { useMyHoldings } from '@/features/auth/data-access/use-my-holdings'
import { Holding } from '@/features/holdings/ui/holding'
import { SharedTokens } from '@/features/holdings/ui/shared-tokens'
import { useLoop } from '@/features/pixel/data-access/use-loop'
import { useOpenProfile } from '@/features/network/data-access/use-open-profile'
import type { RoomWaves } from '@/features/rooms/data-access/use-room-waves'
import { HandshakeAction } from '@/features/rooms/ui/handshake-action'
import { MeetingDetails } from '@/features/rooms/ui/meeting-details'
import { memberLine, presetLine } from '@/features/rooms/util/member-line'
import { memberName } from '@/features/rooms/util/member-name'
import { sharedTokens } from '@/features/rooms/util/shared-tokens'
import { waveErrorMessage } from '@/features/rooms/util/waves'
import { SafetyActions } from '@/features/safety/ui/safety-actions'
import { PresetIcon } from '@/features/ui/ui/preset-icon'
import { TsAvatar } from '@/features/ui/ui/ts-avatar'
import { TsButton } from '@/features/ui/ui/ts-button'
import { TsCoingeckoAttribution } from '@/features/ui/ui/ts-coingecko-attribution'
import { TsIcon } from '@/features/ui/ui/ts-icon'
import { TsSeal } from '@/features/ui/ui/ts-seal'
import { TsSheet } from '@/features/ui/ui/ts-sheet'
import { TsTag } from '@/features/ui/ui/ts-tag'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapLight } from '@/features/ui/util/haptics'
import { TS } from '@/features/ui/util/ts-colors'

type Props = {
  address: string
  cached: VisibleMember | undefined
  onClose: () => void
  roomId: string
  roomName: string
  waves: RoomWaves
}

/** The disabled "waiting" button breathes on the native thread, so it reads as pending and not as broken. */
function WavePending() {
  const turn = useLoop(1800)
  const opacity = turn.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.55, 1, 0.55] })
  return (
    <Animated.View style={{ opacity }}>
      <TsButton disabled label="Waiting for a wave back" variant="secondary" />
    </Animated.View>
  )
}

/** Tier or common tokens under the name; a card with neither says nothing, not "Open card". */
function cardLine(m: VisibleMember, mine: Parameters<typeof memberLine>[1]) {
  const line = memberLine(m, mine)
  return line === presetLine(m.preset) ? undefined : line
}

type WaveProps = { address: string; roomName: string; waves: RoomWaves }

/** The wave controls of one member: Wave, waiting, Wave back, or the meeting details once accepted. */
function WaveSection({ address, roomName, waves }: WaveProps) {
  const { preset } = useSession().session?.profile ?? {}
  const { wave } = waves
  const state = waves.stateOf(address)
  if (preset === 'ghost') return <TsText variant="meta">Switch to Social to wave.</TsText>
  const failed = wave.isError && wave.variables === address
  const waving = wave.isPending && wave.variables === address
  const code = wave.error instanceof ApiError ? wave.error.code : undefined
  return (
    <View style={{ gap: 8 }}>
      {state.kind === 'accepted' ? (
        <MeetingDetails contact={state.contact} waveId={state.waveId}>
          <HandshakeAction
            address={state.contact.address}
            name={memberName(state.contact)}
            roomName={roomName}
            waveId={state.waveId}
          />
        </MeetingDetails>
      ) : null}
      {state.kind === 'waiting' ? <WavePending /> : null}
      {state.kind === 'none' || state.kind === 'incoming' ? (
        <TsButton
          disabled={waving}
          label={waving ? 'Waving…' : state.kind === 'incoming' ? 'Wave back' : 'Wave'}
          onPress={() => {
            tapLight()
            wave.mutate(address)
          }}
        />
      ) : null}
      <View accessibilityLiveRegion="polite">
        {failed ? (
          <TsText className="text-center" style={{ color: TS.down }} variant="meta">
            {waveErrorMessage(code)}
          </TsText>
        ) : null}
      </View>
    </View>
  )
}

/** The card of one member: the cached card first, then what the server answers. The wave action sits above the holdings, so the primary button is in view without scrolling a tall card. */
export function MemberCard({ address, cached, onClose, roomId, roomName, waves }: Props) {
  const { authFetch, session } = useSession()
  const openProfile = useOpenProfile()
  // Nothing shows while your tokens load, or with no match.
  const mine = useMyHoldings({ staleTime: 60_000 }).data?.holdings
  const { data, error } = useQuery<MemberView>({
    // The cached card has no quotes yet: the logos fill in when the answer comes.
    placeholderData: cached && { ...cached, quotes: [] },
    queryFn: () => authFetch<MemberView>(`/rooms/${roomId}/members/${address}`),
    queryKey: ['member', roomId, address],
    retry: false,
  })
  const gone = error instanceof ApiError && (error.code === 'not_found' || error.code === 'forbidden')
  const m = gone ? undefined : data
  const met = waves.stateOf(address)
  const [reporting, setReporting] = useState(false)
  // An accepted wave opens its own sheet: close this one first so the two never stack.
  const meeting = waves.meeting
  useEffect(() => {
    if (meeting) onClose()
  }, [meeting, onClose])
  const name = met.kind === 'accepted' ? memberName(met.contact) : m ? memberName(m) : 'Member'
  return (
    <TsSheet
      leading={m ? <TsAvatar address={m.address} demo={m.demo} size={48} /> : undefined}
      modal
      onClose={onClose}
      subtitle={m ? cardLine(m, mine) : undefined}
      title={name}
      titleAfter={
        m ? (
          <>
            {m.verified ? <TsSeal size={16} /> : null}
            <PresetIcon label={presetLine(m.preset)} preset={m.preset} size={16} />
            {m.demo ? <TsTag label="DEMO" tone="outline" /> : null}
          </>
        ) : undefined
      }
    >
      {gone ? <TsText variant="meta">Member no longer visible.</TsText> : null}
      {m ? (
        <>
          {m.meetPoint || address !== session?.address ? (
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6, minHeight: 20 }}>
              {m.meetPoint ? <TsIcon color={TS.text2} name="explore" size={16} /> : null}
              <TsText className="text-ts-text-2" numberOfLines={2} style={{ flex: 1, fontSize: 14, lineHeight: 20 }}>
                {m.meetPoint ? `Meet point: ${m.meetPoint}` : ''}
              </TsText>
              {address === session?.address ? null : (
                <Pressable
                  accessibilityLabel="View profile"
                  accessibilityRole="button"
                  hitSlop={12}
                  onPress={() => {
                    onClose()
                    openProfile(address)
                  }}
                  style={({ pressed }) => ({ alignItems: 'center', flexDirection: 'row', opacity: pressed ? 0.6 : 1 })}
                >
                  <TsText className="font-inter-medium" style={{ color: TS.accent, fontSize: 14, lineHeight: 20 }}>
                    View profile
                  </TsText>
                  <TsIcon color={TS.accent} name="chevron" size={14} strokeWidth={2} />
                </Pressable>
              )}
            </View>
          ) : null}
          <SharedTokens symbols={mine ? sharedTokens(mine, m.holdings) : []} />
          {reporting ? null : <WaveSection address={address} roomName={roomName} waves={waves} />}
          {m.holdings.length > 0 ? (
            <View>
              <TsText style={{ fontSize: 17, lineHeight: 22 }} variant="rowTitle">
                Holdings
              </TsText>
              {/* `Holding` is a bare row: the hairline between rows comes from here, the side padding from the sheet. */}
              {m.holdings.map((h, i) => (
                <View
                  key={h.token ?? i}
                  style={{
                    borderBottomColor: TS.line,
                    borderBottomWidth: i === m.holdings.length - 1 ? 0 : 1,
                    paddingVertical: 12,
                  }}
                >
                  <Holding h={h} onOpen={onClose} quote={m.quotes.find((q) => q.token === h.token)} />
                </View>
              ))}
              <TsCoingeckoAttribution />
            </View>
          ) : null}
          <SafetyActions address={address} name={name} onBlocked={onClose} onOpen={setReporting} roomId={roomId} />
        </>
      ) : null}
    </TsSheet>
  )
}
