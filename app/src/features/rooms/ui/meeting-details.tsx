import type { Contact } from '@tailseek/sdk'
import type { ReactNode } from 'react'
import { View } from 'react-native'

import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelSheet } from '@/features/pixel/ui/pixel-sheet'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'
import type { Meeting } from '@/features/rooms/data-access/use-room-waves'
import { HandshakeAction } from '@/features/rooms/ui/handshake-action'
import { memberName } from '@/features/rooms/util/member-name'

type DetailsProps = { children?: ReactNode; contact: Contact }

/** Where to find who you met (the sheet's title names them); `children` holds an action that belongs under the details. */
export function MeetingDetails({ children, contact }: DetailsProps) {
  return (
    <View className="gap-2">
      <PixelText variant="label">WAVE ACCEPTED</PixelText>
      <PixelText variant="small">{contact.meetPoint ? `Meet point: ${contact.meetPoint}` : 'No meet point'}</PixelText>
      {children}
    </View>
  )
}

/** The sheet that opens when a wave is accepted. */
export function MeetingModal({ meeting, onClose }: { meeting: Meeting; onClose: () => void }) {
  const { contact, waveId } = meeting
  return (
    <PixelSheet accent={PX.green} modal onClose={onClose} title={`You and ${memberName(contact)} can meet`} titleIsName>
      <MeetingDetails contact={contact}>
        <HandshakeAction name={memberName(contact)} waveId={waveId} />
      </MeetingDetails>
      <PixelButton label="OK" onPress={onClose} />
    </PixelSheet>
  )
}
