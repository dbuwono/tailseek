import type { Contact } from '@tailseek/sdk'
import type { ReactNode } from 'react'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Modal, Pressable, View } from 'react-native'

import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'
import type { Meeting } from '@/features/rooms/data-access/use-room-waves'
import { HandshakeAction } from '@/features/rooms/ui/handshake-action'
import { memberName } from '@/features/rooms/util/member-name'

type DetailsProps = { children?: ReactNode; contact: Contact }

/** Who you met and where to find them; `children` holds an action that belongs under the details. */
export function MeetingDetails({ children, contact }: DetailsProps) {
  return (
    <View className="gap-2">
      <PixelText variant="label">WAVE ACCEPTED</PixelText>
      <PixelText>{memberName(contact)}</PixelText>
      <PixelText variant="small">
        {contact.meetPoint ? `Meet point: ${contact.meetPoint}` : 'No meet point shared.'}
      </PixelText>
      {children}
    </View>
  )
}

/** The sheet that opens when a wave is accepted. */
export function MeetingModal({ meeting, onClose }: { meeting: Meeting; onClose: () => void }) {
  const { contact, waveId } = meeting
  const insets = useSafeAreaInsets()
  return (
    <Modal animationType="slide" onRequestClose={onClose} transparent visible>
      <Pressable
        accessibilityLabel="Close"
        accessibilityRole="button"
        onPress={onClose}
        style={{ backgroundColor: '#0006', flex: 1 }}
      />
      <PixelPanel accent={PX.green} fill={`${PX.panel}F2`}>
        <View className="gap-3 p-4" style={{ paddingBottom: 16 + insets.bottom }}>
          <PixelText accessibilityRole="header" variant="title">{`You and ${memberName(contact)} can meet`}</PixelText>
          <MeetingDetails contact={contact}>
            <HandshakeAction name={memberName(contact)} waveId={waveId} />
          </MeetingDetails>
          <PixelButton label="OK" onPress={onClose} />
        </View>
      </PixelPanel>
    </Modal>
  )
}
