import { useRouter } from 'expo-router'
import type { PublicRoom } from '@tailseek/sdk'
import { useEffect, useState } from 'react'
import { Animated, FlatList, Pressable, RefreshControl, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import {
  useCachedMapRooms,
  useExploreRooms,
  useRefreshExplore,
  useSharedFix,
} from '@/features/discover/data-access/use-public-rooms'
import { PresetSheet } from '@/features/discover/ui/preset-sheet'
import { RoomAvatars } from '@/features/discover/ui/room-avatars'
import { exploreRows, type ExploreRow } from '@/features/discover/util/explore-rows'
import { formatDistance } from '@/features/discover/util/format-distance'
import { useReduceMotion } from '@/features/pixel/data-access/use-reduce-motion'
import { NightSky } from '@/features/pixel/ui/night-sky'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelIcon, PixelLogo } from '@/features/pixel/ui/pixel-art'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PixelToast, TaliSays } from '@/features/pixel/ui/pixel-toast'
import { PX } from '@/features/pixel/util/pixel-colors'

const NOTE_MS = 3000
const ORB = 40

function RoomRow({ onPress, row }: { onPress: () => void; row: ExploreRow }) {
  const { distanceM, inside, room } = row
  return (
    <View
      style={{
        alignItems: 'center',
        backgroundColor: PX.panel,
        borderColor: PX.edge,
        borderWidth: 2,
        flexDirection: 'row',
        gap: 12,
        minHeight: 88,
        paddingHorizontal: 12,
        paddingVertical: 10,
      }}
    >
      {inside ? (
        <View style={{ backgroundColor: PX.magenta, bottom: 0, left: 0, position: 'absolute', top: 0, width: 3 }} />
      ) : null}
      <View className="flex-1 gap-1.5">
        <View className="flex-row items-center gap-2">
          <View style={{ backgroundColor: PX.magenta, height: 6, width: 6 }} />
          <PixelText style={{ color: PX.magenta, fontSize: 10 }} variant="button">
            LIVE
          </PixelText>
          {inside || distanceM !== null ? (
            <PixelText style={{ color: PX.dim }} variant="small">
              {inside ? 'INSIDE' : formatDistance(distanceM!).replace(' away', '')}
            </PixelText>
          ) : null}
        </View>
        <PixelText numberOfLines={1} style={{ fontSize: 15 }} variant="title">
          {room.name}
        </PixelText>
        {room.memberCount > 0 ? (
          <RoomAvatars count={room.memberCount} roomId={room.id} />
        ) : (
          <PixelText style={{ color: PX.dim }} variant="small">
            Be the first here
          </PixelText>
        )}
      </View>
      <PixelButton
        accessibilityLabel={`${inside ? 'Join' : 'Watch'} ${room.name}`}
        label={inside ? 'JOIN' : 'WATCH'}
        onPress={onPress}
        size="sm"
        variant={inside ? 'primary' : 'secondary'}
      />
    </View>
  )
}

/** The radar orb with a slow sweep line while the list refetches. The sweep stands still with Reduce Motion. */
function Scanning() {
  const reduce = useReduceMotion()
  const [t] = useState(() => new Animated.Value(0))
  useEffect(() => {
    if (reduce) return
    const loop = Animated.loop(Animated.timing(t, { duration: 1800, toValue: 1, useNativeDriver: true }))
    loop.start()
    return () => loop.stop()
  }, [reduce, t])
  return (
    <View accessibilityLiveRegion="polite" className="flex-row items-center justify-center gap-3 pb-3">
      <View style={{ height: ORB, width: ORB }}>
        <PixelLogo size={ORB} />
        <Animated.View
          style={{
            height: ORB,
            position: 'absolute',
            transform: [{ rotate: t.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }],
            width: ORB,
          }}
        >
          <View
            style={{
              backgroundColor: PX.amber,
              height: ORB / 2,
              left: ORB / 2 - 1,
              position: 'absolute',
              top: 0,
              width: 2,
            }}
          />
        </Animated.View>
      </View>
      <PixelText style={{ color: PX.amber, fontSize: 11 }} variant="button">
        SCANNING…
      </PixelText>
    </View>
  )
}

/** The live public rooms as a compact feed, newest first and 20 at a time; rooms you are inside are pinned on top. */
export function ExploreFeature() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const rooms = useExploreRooms()
  const mapRooms = useCachedMapRooms()
  const refresh = useRefreshExplore(rooms.refetch)
  const shared = useSharedFix()
  const [note, setNote] = useState<string | null>(null)
  const [joining, setJoining] = useState<PublicRoom | null>(null)
  const [joinBusy, setJoinBusy] = useState(false)

  useEffect(() => {
    if (!note) return
    const id = setTimeout(() => setNote(null), NOTE_MS)
    return () => clearTimeout(id)
  }, [note])

  const paged = rooms.data?.pages.flatMap((page) => page.rooms) ?? []
  const rows = exploreRows(paged, mapRooms, shared?.fix ?? null, shared?.accuracyM ?? 0)
  // ponytail: toasts until create and watch land, in their own tasks.
  const create = () => setNote('Creating rooms comes next.')

  return (
    <NightSky>
      <View className="flex-row items-center gap-3 px-4 pb-4" style={{ paddingTop: insets.top + 16 }}>
        <Pressable accessibilityLabel="Back" accessibilityRole="button" hitSlop={12} onPress={() => router.back()}>
          <PixelIcon color={PX.cream} name="back" />
        </Pressable>
        <PixelText accessibilityRole="header" className="flex-1" variant="title">
          EXPLORE
        </PixelText>
        {rooms.isSuccess ? (
          <PixelText
            style={{ color: PX.dim }}
            variant="label"
          >{`${rows.length}${rooms.hasNextPage ? '+' : ''} live`}</PixelText>
        ) : null}
      </View>
      {note ? (
        <View className="px-4 pb-3">
          <PixelToast text={note} title="SOON" />
        </View>
      ) : null}
      {rooms.isRefetching && !rooms.isFetchingNextPage ? <Scanning /> : null}
      <FlatList
        ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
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
        ListFooterComponent={
          rooms.isFetchingNextPage ? (
            <PixelText className="py-3 text-center" style={{ color: PX.dim }} variant="small">
              Loading more…
            </PixelText>
          ) : undefined
        }
        data={rows}
        keyExtractor={(row) => row.room.id}
        onEndReached={() => {
          if (rooms.hasNextPage && !rooms.isFetching) void rooms.fetchNextPage()
        }}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl
            colors={[PX.amber, PX.magenta]}
            onRefresh={refresh}
            progressBackgroundColor={PX.panel}
            refreshing={rooms.isRefetching && !rooms.isFetchingNextPage}
            tintColor={PX.amber}
          />
        }
        renderItem={({ item }) => (
          <RoomRow
            onPress={() => !joinBusy && (item.inside ? setJoining(item.room) : setNote('Watching comes next.'))}
            row={item}
          />
        )}
      />
      {joining ? (
        <PresetSheet
          key={joining.id}
          onBusy={setJoinBusy}
          onClose={() => setJoining(null)}
          onJoined={() => setJoining(null)}
          room={joining}
        />
      ) : null}
    </NightSky>
  )
}
