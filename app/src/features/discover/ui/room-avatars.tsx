import { View } from 'react-native'

import { PixelAvatar } from '@/features/discover/ui/pixel-avatar'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'

const MAX = 3
const OVERLAP = 10

/** Up to 3 avatars, each sliced by the one before it (left on top), */
/** then the head count in parentheses. Nothing for an empty room. */
export function RoomAvatars({ count, roomId, size = 22 }: { count: number; roomId: string; size?: number }) {
  const shown = Math.min(count, MAX)
  if (shown === 0) return null
  return (
    <View accessibilityLabel={`${count} people here`} accessible className="flex-row items-center">
      {Array.from({ length: shown }, (_, i) => (
        <View key={i} style={{ marginLeft: i === 0 ? 0 : -OVERLAP, zIndex: MAX - i }}>
          {/* ponytail: decorative. The public endpoint returns no member addresses, so these seeds are made up. Use real member avatars once it does. */}
          <PixelAvatar seed={`${roomId}:${i}`} size={size} />
        </View>
      ))}
      <PixelText style={{ color: PX.dim, marginLeft: 6 }} variant="label">{`(${count})`}</PixelText>
    </View>
  )
}
