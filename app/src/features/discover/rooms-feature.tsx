import { useRouter } from 'expo-router'
import { FlatList, RefreshControl } from 'react-native'

import { useRefreshExplore } from '@/features/discover/data-access/use-public-rooms'
import { RoomRow, useExploreRows, useRoomOpen } from '@/features/discover/ui/room-row'
import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'
import { TsHeader } from '@/features/ui/ui/ts-header'
import { TsLargeTitle } from '@/features/ui/ui/ts-large-title'
import { TsScreen } from '@/features/ui/ui/ts-screen'
import { TsState } from '@/features/ui/ui/ts-state'
import { TsText } from '@/features/ui/ui/ts-text'
import { TS } from '@/features/ui/util/ts-colors'

/**
 * Every live public room, behind "See all rooms" on Explore: rows with their posters, newest first and 20 at a time,
 * with the rooms you are inside on top. Pull down to refresh.
 */
export function RoomsFeature() {
  const router = useRouter()
  const tabBarSpace = useTabBarSpace()
  const { rooms, rows } = useExploreRows()
  const refresh = useRefreshExplore(rooms.refetch)
  const { open, sheet } = useRoomOpen()
  return (
    <TsScreen bottom={false}>
      <TsHeader onBack={() => router.back()} />
      <FlatList
        ListEmptyComponent={
          rooms.isError ? (
            <TsState kind="error" onRetry={() => void rooms.refetch()} text="Can't load rooms." />
          ) : rooms.isSuccess ? (
            <TsState kind="empty" text="Be the first to open one here." title="No live rooms yet" />
          ) : (
            <TsState kind="loading" text="Loading rooms…" />
          )
        }
        ListFooterComponent={
          rooms.isFetchingNextPage ? (
            <TsText className="text-center" style={{ paddingVertical: 12 }} variant="meta">
              Loading more…
            </TsText>
          ) : undefined
        }
        ListHeaderComponent={
          <TsLargeTitle
            subtitle={rooms.isSuccess ? `${rows.length}${rooms.hasNextPage ? '+' : ''} open now` : null}
            title="Live rooms"
          />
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
          <RoomRow last={index === rows.length - 1} onPress={() => open(item)} row={item} />
        )}
      />
      {sheet}
    </TsScreen>
  )
}
