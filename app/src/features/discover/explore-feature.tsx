import type { PublicRoom } from '@tailseek/sdk'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { FlatList, Pressable, RefreshControl, View } from 'react-native'
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated'

import {
  useCachedMapRooms,
  useExploreRooms,
  useRefreshExplore,
  useSharedFix,
} from '@/features/discover/data-access/use-public-rooms'
import { ExploreTokens } from '@/features/discover/ui/explore-tokens'
import { PresetSheet } from '@/features/discover/ui/preset-sheet'
import { TopAtEvents } from '@/features/discover/ui/top-at-events'
import { exploreRows, type ExploreRow } from '@/features/discover/util/explore-rows'
import { UNKNOWN_ACCURACY_M } from '@/features/discover/util/fix-accuracy'
import { formatDistance } from '@/features/discover/util/format-distance'
import { useJoinedRoom } from '@/features/rooms/data-access/use-joined-room'
import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'
import { TsLineIcon } from '@/features/ui/ui/ts-line-icon'
import { TsRoomPoster } from '@/features/ui/ui/ts-room-poster'
import { TsRoundButton } from '@/features/ui/ui/ts-round-button'
import { TsScreen } from '@/features/ui/ui/ts-screen'
import { TsSectionHeader } from '@/features/ui/ui/ts-section-header'
import { TsState } from '@/features/ui/ui/ts-state'
import { TsTag } from '@/features/ui/ui/ts-tag'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapLight } from '@/features/ui/util/haptics'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

/**
 * One live room as a row: the poster, the name with a tag at the right ("Joined", "Inside", or how far it is, after
 * "DEMO" on a seeded room), one line of the description, and the head count. The 112 dp row holds a two-line name,
 * the description and the count. The whole row is one button: it opens a room you are in, joins one you are inside, and watches any other.
 */
function RoomRow({ last, onPress, row }: { last: boolean; onPress: () => void; row: ExploreRow }) {
  const { distanceM, inside, room } = row
  const router = useRouter()
  const member = useJoinedRoom(room.id).data !== undefined
  return (
    <Pressable
      accessibilityLabel={`${member ? 'Open' : inside ? 'Join' : 'Watch'} ${room.name}`}
      accessibilityRole="button"
      onPress={() => {
        tapLight()
        if (member) router.push({ params: { id: room.id }, pathname: '/(explore)/room/[id]' })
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
              {room.name}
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

/**
 * The Explore tab: first the hero, the tokens people hold at the most events; then the live public rooms as rows with
 * their posters, newest first and 20 at a time, with the rooms you are inside on top; under the last room, the trending
 * tokens. Pull down to refresh.
 */
export function ExploreFeature() {
  const router = useRouter()
  const tabBarSpace = useTabBarSpace()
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
    <TsScreen bottom={false}>
      <View
        style={{
          alignItems: 'center',
          flexDirection: 'row',
          justifyContent: 'space-between',
          paddingHorizontal: TS_GUTTER,
          paddingTop: 20,
        }}
      >
        <TsText accessibilityRole="header" variant="title">
          Explore
        </TsText>
        <TsRoundButton
          icon="plus"
          label="Start a room"
          onPress={() => {
            tapLight()
            create()
          }}
          size={40}
          tone="fill"
        />
      </View>
      <Animated.View entering={FadeInDown.duration(240).reduceMotion(ReduceMotion.System)} style={{ flex: 1 }}>
        <FlatList
          ListEmptyComponent={
            rooms.isError ? (
              <TsState kind="error" onRetry={() => void rooms.refetch()} text="Can't load rooms." />
            ) : rooms.isSuccess ? (
              <TsState
                actionLabel="Start one"
                kind="empty"
                onAction={create}
                text="Be the first to open one here."
                title="No live rooms yet"
              />
            ) : (
              <TsState kind="loading" text="Loading rooms…" />
            )
          }
          ListFooterComponent={
            <View>
              {rooms.isFetchingNextPage ? (
                <TsText className="text-center" style={{ paddingVertical: 12 }} variant="meta">
                  Loading more…
                </TsText>
              ) : null}
              {/* Only after the last page: while pages remain, the rooms end the list, so the next page loads from them. */}
              {rooms.hasNextPage ? null : <ExploreTokens />}
            </View>
          }
          ListHeaderComponent={
            <View>
              <TopAtEvents />
              <TsSectionHeader
                secondary={rooms.isSuccess ? `${rows.length}${rooms.hasNextPage ? '+' : ''}` : undefined}
                title="Live rooms"
              />
            </View>
          }
          contentContainerStyle={{ flexGrow: 1, paddingBottom: tabBarSpace }}
          data={rows}
          keyExtractor={(row) => row.room.id}
          onEndReached={() => {
            if (rooms.hasNextPage && !rooms.isFetching) void rooms.fetchNextPage()
          }}
          onEndReachedThreshold={0.5}
          refreshControl={
            <RefreshControl
              colors={[TS.accent]}
              onRefresh={refresh}
              progressBackgroundColor={TS.surface}
              refreshing={rooms.isRefetching && !rooms.isFetchingNextPage}
              tintColor={TS.accent}
            />
          }
          renderItem={({ index, item }) => (
            <RoomRow
              last={index === rows.length - 1}
              onPress={() =>
                !joinBusy && (item.inside ? setJoining(item.room) : router.push(`/(explore)/watch/${item.room.id}`))
              }
              row={item}
            />
          )}
        />
      </Animated.View>
      {joining ? (
        <PresetSheet
          key={joining.id}
          onBusy={setJoinBusy}
          onClose={() => setJoining(null)}
          onJoined={() => setJoining(null)}
          room={joining}
        />
      ) : null}
    </TsScreen>
  )
}
