import type { Contact } from '@tailseek/sdk'
import type { ReactNode } from 'react'
import { View } from 'react-native'
import Animated, { ZoomIn } from 'react-native-reanimated'

import { useHandshake } from '@/features/rooms/data-access/use-handshake'
import { useSession } from '@/features/auth/data-access/session-provider'
import type { Meeting } from '@/features/rooms/data-access/use-room-waves'
import { HandshakeAction } from '@/features/rooms/ui/handshake-action'
import { memberName } from '@/features/rooms/util/member-name'
import { TsAvatar } from '@/features/ui/ui/ts-avatar'
import { TsIcon } from '@/features/ui/ui/ts-icon'
import { TsSheet } from '@/features/ui/ui/ts-sheet'
import { TsTag } from '@/features/ui/ui/ts-tag'
import { TsText } from '@/features/ui/ui/ts-text'
import { TS } from '@/features/ui/util/ts-colors'

type DetailsProps = {
  children?: ReactNode
  contact: Contact
  /** The wave was accepted just now: the tag pops in on a spring. */
  fresh?: boolean
  waveId: string
}

/** Where to find who you met (the sheet's title names them); `children` holds an action that belongs under the details. */
export function MeetingDetails({ children, contact, fresh, waveId }: DetailsProps) {
  // Show the furthest state only: once a handshake is signed or sealed, "Wave accepted" is redundant.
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
      {children}
    </View>
  )
}

type ModalProps = { meeting: Meeting; onClose: () => void; roomName: string }

/** The sheet that opens when a wave is accepted: the two of you, the meet point, and the handshake. */
export function MeetingModal({ meeting, onClose, roomName }: ModalProps) {
  const { contact, waveId } = meeting
  const me = useSession().session?.address
  return (
    <TsSheet
      leading={
        <View style={{ flexDirection: 'row' }}>
          {me ? <TsAvatar address={me} ring={TS.surface} size={44} /> : null}
          <View style={{ marginLeft: me ? -14 : 0 }}>
            <TsAvatar address={contact.address} demo={contact.demo} ring={TS.surface} size={44} />
          </View>
        </View>
      }
      modal
      onClose={onClose}
      subtitle="Find each other, then seal it on-chain."
      title={`You and ${memberName(contact)} can meet`}
    >
      <MeetingDetails contact={contact} fresh waveId={waveId}>
        <HandshakeAction
          address={contact.address}
          name={memberName(contact)}
          onClose={onClose}
          roomName={roomName}
          waveId={waveId}
        />
      </MeetingDetails>
    </TsSheet>
  )
}
