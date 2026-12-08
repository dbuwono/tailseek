import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { FlatList, Pressable, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { usePublicRooms, useSharedFix } from '@/features/discover/data-access/use-public-rooms'
import { PixelAvatar } from '@/features/discover/ui/pixel-avatar'
import { exploreRows, type ExploreRow } from '@/features/discover/util/explore-rows'
import { formatDistance } from '@/features/discover/util/format-distance'
import { NightSky } from '@/features/pixel/ui/night-sky'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelIcon } from '@/features/pixel/ui/pixel-art'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PixelToast, TaliSays } from '@/features/pixel/ui/pixel-toast'
import { PX } from '@/features/pixel/util/pixel-colors'

const NOTE_MS = 3000
const MAX_AVATARS = 5
const AVATAR = 36

function RoomCard({ onPress, row }: { onPress: () => void; row: ExploreRow }) {
  const { distanceM, inside, room } = row
  const shown = Math.min(room.memberCount, MAX_AVATARS)
  const more = room.memberCount - shown
  return (
    <PixelPanel edge={inside ? PX.magenta : undefined}>
      <View className="gap-3 p-4">
        <View className="flex-row items-center gap-2">
          <View style={{ backgroundColor: PX.magenta, height: 8, width: 8 }} />
          <PixelText variant="label">
            {`LIVE · ${inside ? 'INSIDE' : distanceM !== null ? formatDistance(distanceM).toUpperCase() : 'WATCH FROM HERE'}`}
          </PixelText>
        </View>
        <PixelText style={{ fontSize: 24, lineHeight: 30 }} variant="title">
          {room.name}
        </PixelText>
        {shown > 0 ? (
          <View className="flex-row items-center">
            {Array.from({ length: shown }, (_, i) => (
              <View key={i} style={{ marginLeft: i === 0 ? 0 : -10 }}>
                {/* ponytail: decorative. The public endpoint returns no member addresses, so these seeds are made up. Use real member avatars once it does. */}
                <PixelAvatar seed={`${room.id}:${i}`} size={AVATAR} />
              </View>
            ))}
            {more > 0 ? <PixelText className="ml-2" variant="label">{`+${more}`}</PixelText> : null}
          </View>
        ) : null}
        <PixelText variant="small">{room.memberCount > 0 ? `${room.memberCount} here` : 'Be the first here'}</PixelText>
        <PixelButton
          accessibilityLabel={`${inside ? 'Join' : 'Watch'} ${room.name}`}
          label={inside ? 'JOIN' : 'WATCH'}
          onPress={onPress}
          variant={inside ? 'primary' : 'secondary'}
        />
      </View>
    </PixelPanel>
  )
}

/** Every live public room as a hallway feed: rooms you are inside first, then the nearest. */
export function ExploreFeature() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const rooms = usePublicRooms()
  const shared = useSharedFix()
  const [note, setNote] = useState<string | null>(null)

  useEffect(() => {
    if (!note) return
    const id = setTimeout(() => setNote(null), NOTE_MS)
    return () => clearTimeout(id)
  }, [note])

  const rows = exploreRows(rooms.data?.rooms ?? [], shared?.fix ?? null, shared?.accuracyM ?? 0)
  // ponytail: toasts until create and join land, in their own tasks.
  const create = () => setNote('Creating rooms comes next.')
  const join = () => setNote('Joining comes next.')

  return (
    <NightSky>
      <View className="flex-row items-center gap-3 px-4 pb-3" style={{ paddingTop: insets.top + 12 }}>
        <Pressable accessibilityLabel="Back" accessibilityRole="button" hitSlop={12} onPress={() => router.back()}>
          <PixelIcon color={PX.cream} name="back" />
        </Pressable>
        <PixelText accessibilityRole="header" variant="title">
          EXPLORE
        </PixelText>
      </View>
      {note ? (
        <View className="px-4 pb-3">
          <PixelToast text={note} title="SOON" />
        </View>
      ) : null}
      <FlatList
        ItemSeparatorComponent={() => <View style={{ height: 16 }} />}
        ListEmptyComponent={
          rooms.isError ? (
            <PixelToast text="Pull down to try again." title="CAN'T LOAD ROOMS" tone="danger" />
          ) : rooms.isSuccess ? (
            <View className="gap-3">
              <TaliSays text="No live rooms anywhere yet. Start the first one." />
              <PixelButton label="START ONE" onPress={create} />
            </View>
          ) : (
            <View />
          )
        }
        contentContainerStyle={{ paddingBottom: 24, paddingHorizontal: 16 }}
        data={rows}
        keyExtractor={(row) => row.room.id}
        onRefresh={() => void rooms.refetch()}
        refreshing={rooms.isRefetching}
        renderItem={({ item }) => <RoomCard onPress={join} row={item} />}
      />
    </NightSky>
  )
}
