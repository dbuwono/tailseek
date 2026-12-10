import { useRouter } from 'expo-router'
import { RefreshControl, ScrollView, View } from 'react-native'
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated'

import { useRefreshExplore } from '@/features/discover/data-access/use-public-rooms'
import { ExploreTokens } from '@/features/discover/ui/explore-tokens'
import { RoomRow, useExploreRows, useRoomOpen } from '@/features/discover/ui/room-row'
import { TopAtEvents } from '@/features/discover/ui/top-at-events'
import { nearestRows } from '@/features/discover/util/explore-rows'
import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'
import { TsRoundButton } from '@/features/ui/ui/ts-round-button'
import { TsRow } from '@/features/ui/ui/ts-row'
import { TsScreen } from '@/features/ui/ui/ts-screen'
import { TsSectionHeader } from '@/features/ui/ui/ts-section-header'
import { TsState } from '@/features/ui/ui/ts-state'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapLight } from '@/features/ui/util/haptics'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

const MAX_ROOMS = 3

/**
 * The Explore tab, kept short so the hero stays in view: first the tokens people hold at the most events; then the 3
 * nearest live rooms (the ones you are inside first) with "See all rooms", which opens the full list; then the
 * trending tokens. Pull down to refresh.
 */
export function ExploreFeature() {
  const router = useRouter()
  const tabBarSpace = useTabBarSpace()
  const { rooms, rows } = useExploreRows()
  const refresh = useRefreshExplore(rooms.refetch)
  const { open, sheet } = useRoomOpen()
  const shown = nearestRows(rows, MAX_ROOMS)
  const more = rows.length > shown.length || !!rooms.hasNextPage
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
        <ScrollView
          contentContainerStyle={{ paddingBottom: tabBarSpace }}
          refreshControl={
            <RefreshControl
              colors={[TS.accent]}
              onRefresh={refresh}
              progressBackgroundColor={TS.surface}
              refreshing={rooms.isRefetching}
              tintColor={TS.accent}
            />
          }
        >
          <TopAtEvents />
          <TsSectionHeader
            secondary={rooms.isSuccess ? `${rows.length}${rooms.hasNextPage ? '+' : ''}` : undefined}
            title="Live rooms"
          />
          {shown.map((row, i) => (
            <RoomRow key={row.room.id} last={i === shown.length - 1 && !more} onPress={() => open(row)} row={row} />
          ))}
          {more ? (
            <TsRow
              chevron
              last
              onPress={() => {
                tapLight()
                router.push('/(explore)/rooms')
              }}
              title="See all rooms"
            />
          ) : null}
          {shown.length > 0 ? null : (
            <View style={{ height: 200 }}>
              {rooms.isError ? (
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
              )}
            </View>
          )}
          <ExploreTokens />
        </ScrollView>
      </Animated.View>
      {sheet}
    </TsScreen>
  )
}
