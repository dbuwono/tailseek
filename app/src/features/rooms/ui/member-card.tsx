import type { VisibleMember } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { View } from 'react-native'

import { useSession } from '@/features/auth/data-access/session-provider'
import { ApiError } from '@/features/auth/data-access/api-fetch'
import { useMyHoldings } from '@/features/auth/data-access/use-my-holdings'
import { PixelAvatar } from '@/features/pixel/ui/pixel-avatar'
import { CoingeckoAttribution } from '@/features/pixel/ui/coingecko-attribution'
import { VerifiedSeal } from '@/features/pixel/ui/pixel-art'
import { PixelChip } from '@/features/pixel/ui/pixel-chip'
import { PixelSheet } from '@/features/pixel/ui/pixel-sheet'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import type { RoomWaves } from '@/features/rooms/data-access/use-room-waves'
import { HandshakeAction } from '@/features/rooms/ui/handshake-action'
import { MeetingDetails } from '@/features/rooms/ui/meeting-details'
import { waveErrorMessage } from '@/features/rooms/util/waves'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { memberName } from '@/features/rooms/util/member-name'
import { sharedTokenChips, sharedTokens, sharedTokensLabel } from '@/features/rooms/util/shared-tokens'
import { SafetyActions } from '@/features/safety/ui/safety-actions'
import { Holding } from '@/features/holdings/ui/holding'

type Props = {
  cached: VisibleMember | undefined
  onClose: () => void
  roomId: string
  address: string
  waves: RoomWaves
}

/** The wave controls of one member: WAVE, waiting, WAVE BACK, or the meeting details once accepted. */
function WaveSection({ address, waves }: { address: string; waves: RoomWaves }) {
  const { preset } = useSession().session?.profile ?? {}
  const { wave } = waves
  const state = waves.stateOf(address)
  if (preset === 'ghost') return <PixelText variant="small">Switch to Social to wave.</PixelText>
  const failed = wave.isError && wave.variables === address
  const code = wave.error instanceof ApiError ? wave.error.code : undefined
  return (
    <View className="gap-2">
      {state.kind === 'accepted' ? (
        <MeetingDetails contact={state.contact}>
          <HandshakeAction name={memberName(state.contact)} waveId={state.waveId} />
        </MeetingDetails>
      ) : null}
      {state.kind === 'waiting' ? <PixelButton disabled label="WAVED · WAITING" variant="secondary" /> : null}
      {state.kind === 'none' || state.kind === 'incoming' ? (
        <PixelButton
          label={state.kind === 'incoming' ? 'WAVE BACK' : 'WAVE'}
          loading={wave.isPending}
          onPress={() => wave.mutate(address)}
        />
      ) : null}
      <View accessibilityLiveRegion="polite">
        {failed ? <PixelText variant="small">{waveErrorMessage(code)}</PixelText> : null}
      </View>
    </View>
  )
}

/** The icebreaker row: the tokens of this card that you hold too. Nothing shows while your tokens load, or with no match. */
function SharedTokens({ holdings }: { holdings: VisibleMember['holdings'] }) {
  const mine = useMyHoldings({ staleTime: 60_000 }).data?.holdings
  const symbols = mine ? sharedTokens(mine, holdings) : []
  if (symbols.length === 0) return null
  const { more, shown } = sharedTokenChips(symbols)
  return (
    <View accessibilityLabel={sharedTokensLabel(symbols)} accessible className="gap-2">
      <PixelText variant="label">YOU BOTH HOLD</PixelText>
      <View className="flex-row flex-wrap gap-2">
        {shown.map((symbol, i) => (
          <PixelChip key={i} label={symbol} tone="green" />
        ))}
        {more > 0 ? <PixelChip label={`+${more}`} /> : null}
      </View>
    </View>
  )
}

/** The card of one member: the cached card first, then what the server answers. WAVE comes below the holdings. */
export function MemberCard({ address, cached, onClose, roomId, waves }: Props) {
  const { authFetch } = useSession()
  const { data, error } = useQuery<VisibleMember>({
    placeholderData: cached,
    queryFn: () => authFetch<VisibleMember>(`/rooms/${roomId}/members/${address}`),
    queryKey: ['member', roomId, address],
    retry: false,
  })
  const gone = error instanceof ApiError && (error.code === 'not_found' || error.code === 'forbidden')
  const m = gone ? undefined : data
  const met = waves.stateOf(address)
  const [reporting, setReporting] = useState(false)
  const name = met.kind === 'accepted' ? memberName(met.contact) : m ? memberName(m) : 'Member'
  return (
    <PixelSheet
      leading={m ? <PixelAvatar seed={m.address} size={48} /> : undefined}
      modal
      onClose={onClose}
      title={name}
      titleAfter={m?.verified ? <VerifiedSeal /> : undefined}
      titleIsName
    >
      {gone ? <PixelText variant="small">Member no longer visible.</PixelText> : null}
      {m ? (
        <>
          <View className="flex-row gap-2">
            <PixelChip label={m.preset.toUpperCase()} tone="violet" />
          </View>
          <SharedTokens holdings={m.holdings} />
          {m.meetPoint ? <PixelText variant="small">{`Meet point: ${m.meetPoint}`}</PixelText> : null}
          {m.holdings.map((h, i) => (
            <Holding h={h} key={h.token ?? i} />
          ))}
          {m.holdings.length > 0 ? <CoingeckoAttribution /> : null}
          {reporting ? null : <WaveSection address={address} waves={waves} />}
          <SafetyActions address={address} name={name} onBlocked={onClose} onOpen={setReporting} roomId={roomId} />
        </>
      ) : null}
    </PixelSheet>
  )
}
