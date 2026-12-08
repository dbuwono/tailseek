import type { Contact } from '@tailseek/sdk'
import { View } from 'react-native'

import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { memberName } from '@/features/rooms/util/member-name'

/** The people you met in this room, with their meet point. Nothing while there are none. */
export function RoomMet({ contacts }: { contacts: Contact[] }) {
  if (contacts.length === 0) return null
  return (
    <PixelPanel>
      <View className="gap-2 p-3">
        <PixelText variant="label">MET</PixelText>
        {contacts.map((c) => (
          <PixelText
            key={c.address}
            variant="small"
          >{`${memberName(c)} · ${c.meetPoint ?? 'No meet point shared.'}`}</PixelText>
        ))}
      </View>
    </PixelPanel>
  )
}
