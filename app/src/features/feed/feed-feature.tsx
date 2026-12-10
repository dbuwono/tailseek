import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { RefreshControl, SectionList, View } from 'react-native'

import { useFeed } from '@/features/feed/data-access/use-feed'
import { FeedPost } from '@/features/feed/ui/feed-post'
import { feedItems } from '@/features/feed/util/feed-line'
import {
  FEED_FILTERS,
  type FeedFilter,
  feedHeading,
  feedSections,
  filterFeed,
  filterWantsMore,
} from '@/features/feed/util/feed-sections'
import { useNetwork } from '@/features/network/data-access/use-network'
import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'
import { TsChip } from '@/features/ui/ui/ts-chip'
import { TsCoingeckoAttribution } from '@/features/ui/ui/ts-coingecko-attribution'
import { TsDivider } from '@/features/ui/ui/ts-divider'
import { TsLargeTitle } from '@/features/ui/ui/ts-large-title'
import { TsScreen } from '@/features/ui/ui/ts-screen'
import { TsSectionHeader } from '@/features/ui/ui/ts-section-header'
import { TsState } from '@/features/ui/ui/ts-state'
import { TsText } from '@/features/ui/ui/ts-text'
import { TS } from '@/features/ui/util/ts-colors'

/**
 * The Feed tab: what the people in your network did, newest first, as posts under day headings. The chips filter the
 * posts by kind; the server has no filter, so a filter with few matches keeps loading pages until it has a screenful
 * or the feed ends. Pull down to refresh; it loads more as you scroll.
 */
export function FeedFeature() {
  const router = useRouter()
  const tabBarSpace = useTabBarSpace()
  const { data, fetchNextPage, hasNextPage, isError, isFetching, isFetchingNextPage, isFetchNextPageError, refetch } =
    useFeed()
  const people = useNetwork().data?.people.length
  const [pulled, setPulled] = useState(false)
  const [filter, setFilter] = useState<FeedFilter>(null)
  // A handshake or a closed room shows up when you come back to the tab. A load that already runs is left alone.
  useFocusEffect(
    useCallback(() => {
      void refetch({ cancelRefetch: false })
    }, [refetch]),
  )
  const all = feedItems(data?.pages)
  const items = filterFeed(all, filter)
  // A page that failed stops the chain, or it would retry without end; the Retry of the state starts it again.
  const wantsMore = filterWantsMore(filter, items.length, hasNextPage) && !isFetchNextPageError
  useEffect(() => {
    if (wantsMore && !isFetching) void fetchNextPage()
  }, [fetchNextPage, isFetching, wantsMore])

  return (
    <TsScreen bottom={false}>
      <TsLargeTitle
        style={{ paddingTop: 20 }}
        subtitle={people === undefined ? null : `Your network · ${people} ${people === 1 ? 'person' : 'people'}`}
        title="Feed"
      >
        {all.length > 0 ? (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {FEED_FILTERS.map(({ kind, label }) => (
              <TsChip active={filter === kind} key={label} label={label} onPress={() => setFilter(kind)} />
            ))}
          </View>
        ) : null}
      </TsLargeTitle>
      <SectionList
        ItemSeparatorComponent={TsDivider}
        ListEmptyComponent={
          all.length > 0 ? (
            wantsMore ? (
              <TsState kind="loading" />
            ) : hasNextPage ? (
              <TsState kind="error" onRetry={() => void fetchNextPage()} text="Feed didn't load." />
            ) : (
              <TsState kind="empty" text="Nothing of this kind yet." />
            )
          ) : data ? (
            <TsState
              actionLabel="Find a room"
              kind="empty"
              onAction={() => router.navigate('/')}
              text="Meet people at a room. Their moves show up here."
              title="No moves yet"
            />
          ) : isError ? (
            <TsState kind="error" onRetry={() => void refetch()} text="Feed didn't load." />
          ) : (
            <TsState kind="loading" />
          )
        }
        ListFooterComponent={
          <View style={{ alignItems: 'center', paddingTop: 8 }}>
            {isFetchingNextPage ? <TsText variant="meta">Loading more…</TsText> : null}
            {items.some((item) => item.kind === 'holding') ? <TsCoingeckoAttribution /> : null}
          </View>
        }
        contentContainerStyle={{ flexGrow: 1, paddingBottom: tabBarSpace }}
        keyExtractor={(item) => item.id}
        onEndReached={() => {
          if (hasNextPage && !isFetching) void fetchNextPage()
        }}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl
            colors={[TS.accent]}
            onRefresh={() => {
              setPulled(true)
              void refetch().finally(() => setPulled(false))
            }}
            progressBackgroundColor={TS.surface}
            refreshing={pulled}
            tintColor={TS.accent}
          />
        }
        renderItem={({ item }) => <FeedPost item={item} />}
        renderSectionFooter={() => <TsDivider />}
        renderSectionHeader={({ section }) => {
          const { primary, secondary } = feedHeading(section.title)
          return <TsSectionHeader secondary={secondary} title={primary} />
        }}
        sections={feedSections(items)}
        stickySectionHeadersEnabled={false}
      />
    </TsScreen>
  )
}
