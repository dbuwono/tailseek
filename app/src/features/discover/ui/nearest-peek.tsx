import type { PublicRoom } from '@tailseek/sdk'
import { useRouter } from 'expo-router'
import { Pressable, View } from 'react-native'

import { formatDistance } from '@/features/discover/util/format-distance'
import { useInRoom } from '@/features/rooms/data-access/use-joined-room'
import { TsBlip } from '@/features/ui/ui/ts-blip'
import { TsButton } from '@/features/ui/ui/ts-button'
import { TsRoomPoster } from '@/features/ui/ui/ts-room-poster'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapLight } from '@/features/ui/util/haptics'
import { TS_GUTTER } from '@/features/ui/util/ts-colors'
import { roomTitle } from '@/features/ui/util/poster-look'

type Props = {
  distanceM: number
  inside: boolean
  /** Opens the join sheet of the room. */
  onJoin: () => void
  /** Opens the room's preview sheet. */
  onOpen: () => void
  room: PublicRoom
}

type RowProps = Omit<Props, 'distanceM'> & {
  /** In a list of rooms the line ends in the distance, and the row itself is the way to view the room. */
  distanceM?: number
}

/**
 * One room as a peek row: poster, name and the line under it. A tap on the row opens its preview; the button opens the
 * room when you are in it, joins when you are inside, and else (only without a distance) opens the preview.
 */
export function PeekRow({ distanceM, inside, onJoin, onOpen, room }: RowProps) {
  const router = useRouter()
  const member = useInRoom(room.id)
  const here = room.memberCount > 0 ? `${room.memberCount} here` : 'Be the first here'
  const line = member
    ? `You're in · ${here}`
    : inside
      ? `You're inside · ${here}`
      : distanceM === undefined
        ? here
        : `${here} · ${formatDistance(distanceM).replace(' away', '')}`
  const action = member ? 'Open' : inside ? 'Join' : distanceM === undefined ? 'View' : null
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12, paddingHorizontal: TS_GUTTER }}>
      <Pressable
        accessibilityHint="Opens the room preview"
        accessibilityLabel={`${roomTitle(room)}. ${line}`}
        accessibilityRole="button"
        onPress={onOpen}
        style={({ pressed }) => ({
          alignItems: 'center',
          flex: 1,
          flexDirection: 'row',
          gap: 12,
          minHeight: 76,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <TsRoomPoster name={room.name} roomId={room.id} size={64} />
        <View style={{ flex: 1, gap: 4 }}>
          <TsText numberOfLines={1} variant="rowTitle">
            {roomTitle(room)}
          </TsText>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
            {member || inside ? <TsBlip /> : null}
            <TsText
              className="text-ts-text-2"
              numberOfLines={1}
              style={{ flexShrink: 1, fontSize: 14, lineHeight: 20 }}
            >
              {line}
            </TsText>
          </View>
        </View>
      </Pressable>
      {action ? (
        <TsButton
          accessibilityLabel={`${action} ${room.name}`}
          label={action}
          onPress={() => {
            tapLight()
            if (member) router.push({ params: { id: room.id }, pathname: '/room/[id]' })
            else if (inside) onJoin()
            else onOpen()
          }}
          small
        />
      ) : null}
    </View>
  )
}

/** The nearest room, at the bottom of the map: "Nearest / 40 m", then the room as one row. */
export function NearestPeek({ distanceM, ...row }: Props) {
  return (
    <View>
      <TsText accessibilityRole="header" style={{ paddingBottom: 8, paddingHorizontal: TS_GUTTER }} variant="heading">
        Nearest
        <TsText
          className="text-ts-text-2"
          variant="heading"
        >{` / ${formatDistance(distanceM).replace(' away', '')}`}</TsText>
      </TsText>
      <PeekRow {...row} />
    </View>
  )
}
