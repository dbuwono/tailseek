import type { TokenMetrics, VisibleMember } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, View } from 'react-native'

import { useSession } from '@/features/auth/data-access/session-provider'
import { ApiError } from '@/features/auth/data-access/api-fetch'
import { PixelAvatar } from '@/features/discover/ui/pixel-avatar'
import { CoingeckoAttribution } from '@/features/pixel/ui/coingecko-attribution'
import { PixelChip } from '@/features/pixel/ui/pixel-chip'
import { PixelIcon } from '@/features/pixel/ui/pixel-art'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'
import type { RoomWaves } from '@/features/rooms/data-access/use-room-waves'
import { HandshakeAction } from '@/features/rooms/ui/handshake-action'
import { MeetingDetails } from '@/features/rooms/ui/meeting-details'
import { waveErrorMessage } from '@/features/rooms/util/waves'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { memberName } from '@/features/rooms/util/member-name'
import { SafetyActions } from '@/features/safety/ui/safety-actions'
import { formatDays } from '@/features/rooms/util/format-stat'

function Holding({ h }: { h: Partial<TokenMetrics> }) {
  const facts = [
    h.tier ? h.tier.toUpperCase() : null,
    h.holdDays != null ? `${formatDays(h.holdDays)}d held` : null,
    h.portfolioPct != null ? `${h.portfolioPct.toFixed(1)}% of portfolio` : null,
    h.vsEntry != null ? `${h.vsEntry.toFixed(1)}x vs entry` : h.vsEntry === null ? 'Free (airdrop)' : null,
    h.dipBuyer ? 'Dip buyer' : null,
    h.neverSold ? 'Never sold' : null,
  ].filter((f): f is string => f !== null)
  return (
    <View className="gap-1">
      {h.symbol ? <PixelText>{h.symbol}</PixelText> : null}
      {facts.length > 0 ? <PixelText variant="small">{facts.join(' · ')}</PixelText> : null}
    </View>
  )
}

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
  return (
    <Modal animationType="slide" onRequestClose={onClose} transparent visible>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <Pressable accessibilityLabel="Close" onPress={onClose} style={{ backgroundColor: '#0006', flex: 1 }} />
        <View style={{ maxHeight: '75%' }}>
          <PixelPanel fill={`${PX.panel}F2`}>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, padding: 16 }}>
              <View className="flex-row items-center gap-3">
                {m ? <PixelAvatar seed={m.address} size={48} /> : null}
                <PixelText className="flex-1" numberOfLines={1} variant="title">
                  {m ? memberName(m) : 'Member'}
                </PixelText>
                <Pressable accessibilityLabel="Close" accessibilityRole="button" hitSlop={12} onPress={onClose}>
                  <PixelIcon color={PX.cream} name="close" />
                </Pressable>
              </View>
              {gone ? <PixelText variant="small">This member is not visible anymore.</PixelText> : null}
              {m ? (
                <>
                  <View className="flex-row gap-2">
                    <PixelChip label={m.preset.toUpperCase()} tone="violet" />
                    {m.verified ? <PixelChip label="VERIFIED" tone="check" /> : null}
                  </View>
                  {m.meetPoint ? <PixelText variant="small">{`Meet point: ${m.meetPoint}`}</PixelText> : null}
                  {m.holdings.map((h, i) => (
                    <Holding h={h} key={h.token ?? i} />
                  ))}
                  {m.holdings.length > 0 ? <CoingeckoAttribution /> : null}
                  <WaveSection address={address} waves={waves} />
                  <SafetyActions address={address} name={memberName(m)} onBlocked={onClose} roomId={roomId} />
                </>
              ) : null}
            </ScrollView>
          </PixelPanel>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}
