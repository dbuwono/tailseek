import { useRouter } from 'expo-router'
import type { PublicRoom } from '@tailseek/sdk'
import { useState } from 'react'
import { Animated, FlatList, RefreshControl, View } from 'react-native'

import {
  useCachedMapRooms,
  useExploreRooms,
  useRefreshExplore,
  useSharedFix,
} from '@/features/discover/data-access/use-public-rooms'
import { PresetSheet } from '@/features/discover/ui/preset-sheet'
import { TopAtEvents } from '@/features/discover/ui/top-at-events'
import { TrendingNow } from '@/features/discover/ui/trending-now'
import { exploreRows, type ExploreRow } from '@/features/discover/util/explore-rows'
import { UNKNOWN_ACCURACY_M } from '@/features/discover/util/fix-accuracy'
import { formatDistance } from '@/features/discover/util/format-distance'
import { useLoop } from '@/features/pixel/data-access/use-loop'
import { useJoinedRoom } from '@/features/rooms/data-access/use-joined-room'
import { NightSky } from '@/features/pixel/ui/night-sky'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelLogo } from '@/features/pixel/ui/pixel-art'
import { PixelChip } from '@/features/pixel/ui/pixel-chip'
import { PixelHeader } from '@/features/pixel/ui/pixel-header'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PixelToast, TaliSays } from '@/features/pixel/ui/pixel-toast'
import { PX } from '@/features/pixel/util/pixel-colors'
import { GUTTER } from '@/features/pixel/util/pixel-layout'

const ORB = 40

function RoomRow({ onPress, row }: { onPress: () => void; row: ExploreRow }) {
  const { distanceM, inside, room } = row
  const router = useRouter()
  const member = useJoinedRoom(room.id).data !== undefined
  return (
    <PixelPanel edge={inside ? PX.magenta : PX.edge}>
      <View className="flex-row items-center gap-3 px-3 py-2.5" style={{ minHeight: 82 }}>
        <View className="flex-1 gap-1.5">
          <View className="flex-row items-center gap-2">
            <View style={{ backgroundColor: PX.magenta, height: 6, width: 6 }} />
            <PixelText style={{ color: PX.magenta, fontSize: 10 }} variant="button">
              LIVE
            </PixelText>
            {inside || distanceM !== null ? (
              <PixelText style={{ color: PX.lavender, fontSize: 10 }} variant="button">
                {inside ? 'INSIDE' : formatDistance(distanceM!).replace(' away', '').toUpperCase()}
              </PixelText>
            ) : null}
          </View>
          <PixelText numberOfLines={1} style={{ fontSize: 15 }} variant="title">
            {room.name}
          </PixelText>
          {room.memberCount > 0 ? (
            <PixelChip label={`${room.memberCount} IN`} />
          ) : (
            <PixelText style={{ color: PX.dim }} variant="small">
              Be the first here
            </PixelText>
          )}
        </View>
        <PixelButton
          accessibilityLabel={`${member ? 'Open' : inside ? 'Join' : 'Watch'} ${room.name}`}
          label={member ? 'OPEN' : inside ? 'JOIN' : 'WATCH'}
          onPress={member ? () => router.push({ params: { id: room.id }, pathname: '/(explore)/room/[id]' }) : onPress}
          size="sm"
          variant={member || inside ? 'primary' : 'secondary'}
        />
      </View>
    </PixelPanel>
  )
}

/** The radar orb with a slow sweep line while the list refetches. The sweep stands still with Reduce Motion. */
function Scanning() {
  const t = useLoop(1800)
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

/** The panels above the room list: CoinGecko trending, then the tokens of recent events. */
function ExploreHeader() {
  return (
    <>
      <TrendingNow />
      <TopAtEvents />
    </>
  )
}

/** The live public rooms as a compact feed, newest first and 20 at a time; rooms you are inside are pinned on top. */
export function ExploreFeature() {
  const router = useRouter()
  const rooms = useExploreRooms()
  const mapRooms = useCachedMapRooms()
  const refresh = useRefreshExplore(rooms.refetch)
  const shared = useSharedFix()
  const [joining, setJoining] = useState<PublicRoom | null>(null)
  const [joinBusy, setJoinBusy] = useState(false)

  const paged = rooms.data?.pages.flatMap((page) => page.rooms) ?? []
  const rows = exploreRows(paged, mapRooms, shared?.fix ?? null, shared?.accuracyM ?? UNKNOWN_ACCURACY_M)
  const create = () => router.push('/(explore)/create')

  return (
    <NightSky>
      <PixelHeader
        right={
          rooms.isSuccess ? (
            <PixelText style={{ color: PX.dim, lineHeight: 24 }} variant="label">
              {`${rows.length}${rooms.hasNextPage ? '+' : ''} ${rows.length === 1 && !rooms.hasNextPage ? 'ROOM' : 'ROOMS'}`}
            </PixelText>
          ) : null
        }
        title="EXPLORE"
      />
      {rooms.isRefetching && !rooms.isFetchingNextPage ? <Scanning /> : null}
      <FlatList
        ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
        ListHeaderComponent={ExploreHeader}
        ListEmptyComponent={
          rooms.isError ? (
            <PixelToast text="Pull down to retry." title="CAN'T LOAD ROOMS" tone="danger" />
          ) : rooms.isSuccess ? (
            <View className="gap-3">
              <TaliSays text="No live rooms yet." />
              <PixelButton label="START ONE" onPress={create} />
            </View>
          ) : (
            <PixelText className="py-3 text-center" style={{ color: PX.dim }} variant="small">
              Loading rooms…
            </PixelText>
          )
        }
        contentContainerStyle={{ paddingBottom: 24, paddingHorizontal: GUTTER }}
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
            onPress={() =>
              !joinBusy && (item.inside ? setJoining(item.room) : router.push(`/(explore)/watch/${item.room.id}`))
            }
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
