import type { PublicRoom } from '@tailseek/sdk'
import { useRouter } from 'expo-router'
import { View } from 'react-native'

import { formatDistance } from '@/features/discover/util/format-distance'
import { useJoinedRoom } from '@/features/rooms/data-access/use-joined-room'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelChip } from '@/features/pixel/ui/pixel-chip'
import { PixelSheet } from '@/features/pixel/ui/pixel-sheet'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'

/** About how tall the sheet is; the map centres the room in the space above it. */
export const SHEET_HEIGHT = 330

type Props = {
  /** Metres to the room's centre, null with no fix. */
  distanceM: number | null
  inside: boolean
  onAllowLocation: () => void
  onClose: () => void
  onJoin: () => void
  onWatch: () => void
  room: PublicRoom
}

/** The popup for one room: slides up, closes by the X, a swipe down, or a tap on the map. */
export function RoomSheet({ distanceM, inside, onAllowLocation, onClose, onJoin, onWatch, room }: Props) {
  const router = useRouter()
  const member = useJoinedRoom(room.id).data !== undefined
  return (
    <PixelSheet edge={inside ? PX.magenta : PX.amber} onClose={onClose} title={room.name}>
      <View className="flex-row items-center gap-2">
        <PixelChip label="LIVE" tone="coral" />
        <PixelChip label={`${room.memberCount} IN`} />
      </View>
      <PixelText variant="small">
        {member
          ? "You're in."
          : inside
            ? "You're inside."
            : distanceM !== null
              ? `${formatDistance(distanceM).replace(' away', '')} away. Walk in to join.`
              : 'Turn on location to join.'}
      </PixelText>
      {member ? (
        <PixelButton
          accessibilityLabel={`Open ${room.name}`}
          label="OPEN"
          onPress={() => router.push({ params: { id: room.id }, pathname: '/room/[id]' })}
        />
      ) : inside ? (
        <PixelButton accessibilityLabel={`Join ${room.name}`} label="JOIN" onPress={onJoin} />
      ) : (
        <View className="gap-2">
          {distanceM !== null ? (
            <PixelButton
              accessibilityLabel="Join, unavailable: you are not inside"
              disabled
              label="JOIN"
              variant="secondary"
            />
          ) : (
            <PixelButton label="ALLOW LOCATION" onPress={onAllowLocation} variant="secondary" />
          )}
          <PixelButton accessibilityLabel={`Watch ${room.name}`} label="WATCH" onPress={onWatch} variant="ghost" />
        </View>
      )}
    </PixelSheet>
  )
}
