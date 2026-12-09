import type { PublicRoom } from '@tailseek/sdk'
import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { Animated, PanResponder, Pressable, View } from 'react-native'

import { RoomAvatars } from '@/features/discover/ui/room-avatars'
import { formatDistance } from '@/features/discover/util/format-distance'
import { useJoinedRoom } from '@/features/rooms/data-access/use-joined-room'
import { useReduceMotion } from '@/features/pixel/data-access/use-reduce-motion'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelChip } from '@/features/pixel/ui/pixel-chip'
import { PixelIcon } from '@/features/pixel/ui/pixel-art'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'

/** About how tall the sheet is; the map centres the room in the space above it. */
export const SHEET_HEIGHT = 330
const SWIPE_CLOSE = 50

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
  const reduce = useReduceMotion()
  const router = useRouter()
  const member = useJoinedRoom(room.id).data !== undefined
  const [y] = useState(() => new Animated.Value(SHEET_HEIGHT))
  useEffect(() => {
    if (reduce) y.setValue(0)
    else Animated.timing(y, { duration: 220, toValue: 0, useNativeDriver: true }).start()
  }, [reduce, y])
  const [pan] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderRelease: (_, g) => g.dy > SWIPE_CLOSE && onClose(),
    }),
  )

  return (
    <Animated.View
      style={{ bottom: 12, left: 12, position: 'absolute', right: 12, transform: [{ translateY: y }] }}
      {...pan.panHandlers}
    >
      <PixelPanel edge={inside ? PX.magenta : PX.amber} fill={`${PX.panel}F2`}>
        <View className="gap-3 p-4">
          <View className="flex-row items-start justify-between gap-3">
            <PixelText className="flex-1" numberOfLines={2} variant="title">
              {room.name}
            </PixelText>
            <Pressable accessibilityLabel="Close" accessibilityRole="button" hitSlop={12} onPress={onClose}>
              <PixelIcon color={PX.cream} name="close" />
            </Pressable>
          </View>
          <View className="flex-row items-center gap-2">
            <PixelChip label="LIVE" tone="coral" />
            <PixelChip label={`${room.memberCount} IN`} />
          </View>
          <RoomAvatars count={room.memberCount} roomId={room.id} />
          <PixelText variant="small">
            {inside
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
        </View>
      </PixelPanel>
    </Animated.View>
  )
}
