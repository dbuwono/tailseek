import type { PublicRoom } from '@tailseek/sdk'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Pressable, View } from 'react-native'

import { useTabPath } from '@/features/core/data-access/use-tab-path'
import { useCachedMapRooms, useExploreRooms, useSharedFix } from '@/features/discover/data-access/use-public-rooms'
import { PresetSheet } from '@/features/discover/ui/preset-sheet'
import { exploreRows, type ExploreRow } from '@/features/discover/util/explore-rows'
import { UNKNOWN_ACCURACY_M } from '@/features/discover/util/fix-accuracy'
import { formatDistance } from '@/features/discover/util/format-distance'
import { useJoinedRoom } from '@/features/rooms/data-access/use-joined-room'
import { TsLineIcon } from '@/features/ui/ui/ts-line-icon'
import { TsRoomPoster } from '@/features/ui/ui/ts-room-poster'
import { TsBone, TsSkeleton } from '@/features/ui/ui/ts-skeleton'
import { TsTag } from '@/features/ui/ui/ts-tag'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapLight } from '@/features/ui/util/haptics'
import { withoutDemoPrefix } from '@/features/ui/util/poster-look'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

/**
 * One live room as a row: the poster, the name with a tag at the right ("Joined", "Inside", or how far it is, after
 * "DEMO" on a seeded room), and the head count. The whole row is one button: it opens a room you are in, joins one you are inside, and watches any other.
 */
export function RoomRow({ last, onPress, row }: { last: boolean; onPress: () => void; row: ExploreRow }) {
  const { distanceM, inside, room } = row
  const router = useRouter()
  const tabPath = useTabPath()
  const member = useJoinedRoom(room.id).data !== undefined
  return (
    <Pressable
      accessibilityLabel={`${member ? 'Open' : inside ? 'Join' : 'Watch'} ${room.name}`}
      accessibilityRole="button"
      onPress={() => {
        tapLight()
        if (member) router.push(tabPath(`/room/${room.id}`))
        else onPress()
      }}
      style={({ pressed }) => ({ backgroundColor: pressed ? TS.tabOn : undefined })}
    >
      <View
        style={{
          alignItems: 'center',
          borderBottomColor: TS.line,
          borderBottomWidth: last ? 0 : 1,
          flexDirection: 'row',
          gap: 14,
          height: 112,
          marginHorizontal: TS_GUTTER,
        }}
      >
        <TsRoomPoster name={room.name} roomId={room.id} size={88} />
        <View style={{ flex: 1, gap: 6 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
            <TsText numberOfLines={2} style={{ flex: 1, fontSize: 17, lineHeight: 22 }} variant="rowTitle">
              {room.demo ? withoutDemoPrefix(room.name) : room.name}
            </TsText>
            {room.demo ? <TsTag label="DEMO" tone="outline" /> : null}
            {member ? (
              <TsTag label="Joined" tone="up" />
            ) : inside ? (
              <TsTag label="Inside" tone="accent" />
            ) : distanceM !== null ? (
              <TsTag label={formatDistance(distanceM).replace(' away', '')} tone="neutral" />
            ) : null}
          </View>
          {room.description ? (
            <TsText className="text-ts-text-2" numberOfLines={1} style={{ fontSize: 14, lineHeight: 20 }}>
              {room.description}
            </TsText>
          ) : null}
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
            <TsLineIcon color={TS.text3} name="people" size={15} />
            <TsText className="text-ts-text-2" numberOfLines={1} style={{ fontSize: 14, lineHeight: 20 }}>
              {room.memberCount > 0 ? `${room.memberCount} here` : 'Be the first here'}
            </TsText>
          </View>
        </View>
      </View>
    </Pressable>
  )
}

/** The place of `count` room rows while the rooms load. */
export function RoomRowsSkeleton({ count }: { count: number }) {
  return (
    <TsSkeleton label="Loading rooms">
      {Array.from({ length: count }, (_, i) => (
        <View
          key={i}
          style={{
            alignItems: 'center',
            borderBottomColor: TS.line,
            borderBottomWidth: i === count - 1 ? 0 : 1,
            flexDirection: 'row',
            gap: 14,
            height: 112,
            marginHorizontal: TS_GUTTER,
          }}
        >
          <TsBone radius={12} size={88} />
          <View style={{ flex: 1, gap: 6 }}>
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
              <TsBone line={22} width={i % 2 ? '44%' : '58%'} />
              <TsBone height={20} radius={10} width={52} />
            </View>
            <TsBone line={20} width={i % 2 ? '82%' : '70%'} />
            <TsBone line={20} width="32%" />
          </View>
        </View>
      ))}
    </TsSkeleton>
  )
}

/** The live public rooms as rows, for Explore and for the full list: the loaded pages, with the rooms you are inside on top. */
export function useExploreRows() {
  const rooms = useExploreRooms()
  const mapRooms = useCachedMapRooms()
  const shared = useSharedFix()
  const paged = rooms.data?.pages.flatMap((page) => page.rooms) ?? []
  return { rooms, rows: exploreRows(paged, mapRooms, shared?.fix ?? null, shared?.accuracyM ?? UNKNOWN_ACCURACY_M) }
}

/**
 * What a tap on a room row does when you are not in the room: the join sheet for a room you are inside, the watch
 * screen for any other. `sheet` goes at the end of the screen.
 */
export function useRoomOpen() {
  const router = useRouter()
  const tabPath = useTabPath()
  const [joining, setJoining] = useState<PublicRoom | null>(null)
  const [busy, setBusy] = useState(false)
  const open = (row: ExploreRow) => {
    if (busy) return
    if (row.inside) setJoining(row.room)
    else router.push(tabPath(`/watch/${row.room.id}`))
  }
  const sheet = joining ? (
    <PresetSheet
      key={joining.id}
      onBusy={setBusy}
      onClose={() => setJoining(null)}
      onJoined={() => setJoining(null)}
      room={joining}
    />
  ) : null
  return { open, sheet }
}
