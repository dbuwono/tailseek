import type { Contact } from '@tailseek/sdk'
import { type ReactNode, useEffect } from 'react'
import { View } from 'react-native'
import Animated, {
  Easing,
  FadeInDown,
  FadeInLeft,
  FadeInRight,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  ZoomIn,
} from 'react-native-reanimated'

import { SharedTokens, type TokenPillItem } from '@/features/holdings/ui/shared-tokens'
import { useHandshake } from '@/features/rooms/data-access/use-handshake'
import { useSession } from '@/features/auth/data-access/session-provider'
import type { Meeting } from '@/features/rooms/data-access/use-room-waves'
import { HandshakeButtons, HandshakeStatus } from '@/features/rooms/ui/handshake-action'
import { memberName } from '@/features/rooms/util/member-name'
import { TsAvatar } from '@/features/ui/ui/ts-avatar'
import { TsIcon } from '@/features/ui/ui/ts-icon'
import { TsSheet } from '@/features/ui/ui/ts-sheet'
import { TsTag } from '@/features/ui/ui/ts-tag'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapSuccess } from '@/features/ui/util/haptics'
import { withoutDemoPrefix } from '@/features/ui/util/poster-look'
import { TS } from '@/features/ui/util/ts-colors'

const HANDSHAKE_HINT = 'You both sign one memo. It goes onchain as proof you met.'

type DetailsProps = {
  children?: ReactNode
  contact: Contact
  fresh?: boolean
  waveId: string
}

export function MeetingDetails({ children, contact, fresh, waveId }: DetailsProps) {
  const { status } = useHandshake(waveId)
  return (
    <View style={{ gap: 12 }}>
      {status === null ? (
        <Animated.View
          entering={fresh ? ZoomIn.springify().damping(11).stiffness(170) : undefined}
          style={{ alignSelf: 'flex-start' }}
        >
          <TsTag label="Wave accepted" tone="up" />
        </Animated.View>
      ) : null}
      {contact.meetPoint ? (
        <View
          style={{
            alignItems: 'center',
            backgroundColor: TS.fill,
            borderRadius: 16,
            flexDirection: 'row',
            gap: 12,
            padding: 14,
          }}
        >
          <View
            style={{
              alignItems: 'center',
              backgroundColor: TS.surface,
              borderRadius: 18,
              height: 36,
              justifyContent: 'center',
              width: 36,
            }}
          >
            <TsIcon name="explore" size={20} />
          </View>
          <View style={{ flex: 1 }}>
            <TsText variant="meta">Meet point</TsText>
            <TsText numberOfLines={2} variant="rowTitle">
              {contact.meetPoint}
            </TsText>
          </View>
        </View>
      ) : null}
      {status === null ? <TsText variant="meta">{HANDSHAKE_HINT}</TsText> : null}
      {children}
    </View>
  )
}

const AVATAR = 76
const HALO = 120

/** Pull both faces together over a slow ping so the match reads as a moment, not a form. */
function MeetHero({ accepted, me, them }: { accepted: boolean; me?: string; them: Contact }) {
  const reduce = useReducedMotion()
  const ping = useSharedValue(0)
  useEffect(() => {
    if (!reduce) ping.set(withRepeat(withTiming(1, { duration: 2000, easing: Easing.out(Easing.quad) }), -1, false))
  }, [ping, reduce])
  const halo = useAnimatedStyle(() => ({
    opacity: 0.9 * (1 - ping.get()),
    transform: [{ scale: 0.75 + 0.45 * ping.get() }],
  }))
  return (
    <View style={{ alignItems: 'center', gap: 14 }}>
      <View style={{ alignItems: 'center', height: HALO + 20, justifyContent: 'center', width: 2 * AVATAR + 40 }}>
        <Animated.View
          style={[
            { backgroundColor: TS.accentSoft, borderRadius: HALO / 2, height: HALO, position: 'absolute', width: HALO },
            halo,
          ]}
        />
        <View style={{ flexDirection: 'row' }}>
          {me ? (
            <Animated.View entering={FadeInLeft.springify().damping(14)}>
              <TsAvatar address={me} ring={TS.surface} size={AVATAR} />
            </Animated.View>
          ) : null}
          <Animated.View entering={FadeInRight.springify().damping(14)} style={{ marginLeft: me ? -18 : 0 }}>
            <TsAvatar address={them.address} demo={them.demo} ring={TS.surface} size={AVATAR} />
          </Animated.View>
        </View>
        <Animated.View
          entering={ZoomIn.delay(280).springify().damping(11).stiffness(170)}
          style={{
            alignItems: 'center',
            backgroundColor: TS.accent,
            borderColor: TS.surface,
            borderRadius: 19,
            borderWidth: 3,
            bottom: 4,
            height: 38,
            justifyContent: 'center',
            position: 'absolute',
            width: 38,
          }}
        >
          <TsIcon color={TS.surface} name="handshake" size={18} />
        </Animated.View>
      </View>
      {accepted ? (
        <Animated.View entering={ZoomIn.delay(380).springify().damping(12)}>
          <TsTag label="Wave accepted" tone="up" />
        </Animated.View>
      ) : null}
    </View>
  )
}

type Step = { body: string; title: string }

function MeetSteps({ meetPoint }: { meetPoint?: string | null }) {
  const steps: Step[] = [
    { body: meetPoint ? `Meet point: ${meetPoint}` : 'Say hi in person.', title: 'Find each other' },
    { body: HANDSHAKE_HINT, title: 'Shake hands onchain' },
  ]
  return (
    <View style={{ backgroundColor: TS.fill, borderRadius: 20, padding: 16 }}>
      {steps.map((step, i) => {
        const last = i === steps.length - 1
        return (
          <Animated.View
            entering={FadeInDown.delay(200 + i * 90)
              .springify()
              .damping(16)}
            key={step.title}
            style={{ flexDirection: 'row', gap: 12 }}
          >
            <View style={{ alignItems: 'center', width: 28 }}>
              <View
                style={{
                  alignItems: 'center',
                  backgroundColor: last ? TS.accent : TS.surface,
                  borderRadius: 14,
                  height: 28,
                  justifyContent: 'center',
                  width: 28,
                }}
              >
                <TsText style={{ color: last ? TS.surface : TS.accent }} variant="label">
                  {String(i + 1)}
                </TsText>
              </View>
              {last ? null : <View style={{ backgroundColor: TS.fill2, flex: 1, marginVertical: 4, width: 2 }} />}
            </View>
            <View style={{ flex: 1, gap: 2, paddingBottom: last ? 0 : 16, paddingTop: 3 }}>
              <TsText variant="rowTitle">{step.title}</TsText>
              <TsText className="text-ts-text-2" variant="meta">
                {step.body}
              </TsText>
            </View>
          </Animated.View>
        )
      })}
    </View>
  )
}

type ModalProps = {
  meeting: Meeting
  onClose: () => void
  roomName: string
  shared?: readonly TokenPillItem[]
}

export function MeetingModal({ meeting, onClose, roomName, shared = [] }: ModalProps) {
  const { contact, waveId } = meeting
  const me = useSession().session?.address
  const { status } = useHandshake(waveId)
  const name = memberName(contact)
  useEffect(() => tapSuccess(), [])
  return (
    <TsSheet
      hero
      leading={<MeetHero accepted={status === null} me={me} them={contact} />}
      modal
      footer={<HandshakeButtons address={contact.address} onClose={onClose} waveId={waveId} />}
      onClose={onClose}
      subtitle={`At ${withoutDemoPrefix(roomName)}`}
      title={status === 'complete' ? `You met ${name}` : `You and ${name} can meet`}
    >
      {status === 'complete' ? null : (
        <>
          <SharedTokens tokens={shared} />
          <MeetSteps meetPoint={contact.meetPoint} />
        </>
      )}
      <HandshakeStatus name={name} quiet waveId={waveId} />
    </TsSheet>
  )
}
