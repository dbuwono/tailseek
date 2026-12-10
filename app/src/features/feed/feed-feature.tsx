import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { RefreshControl, SectionList, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useFeed } from '@/features/feed/data-access/use-feed'
import { FeedPost } from '@/features/feed/ui/feed-post'
import { feedItems } from '@/features/feed/util/feed-line'
import { FEED_FILTERS, type FeedFilter, feedHeading, feedSections } from '@/features/feed/util/feed-sections'
import { useNetwork } from '@/features/network/data-access/use-network'
import { useDarkStatusBar } from '@/features/ui/data-access/use-dark-status-bar'
import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'
import { TsButton } from '@/features/ui/ui/ts-button'
import { TsChip } from '@/features/ui/ui/ts-chip'
import { TsCoingeckoAttribution } from '@/features/ui/ui/ts-coingecko-attribution'
import { TsDivider } from '@/features/ui/ui/ts-divider'
import { TsHeading, TsText } from '@/features/ui/ui/ts-text'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

/**
 * The Feed tab: what the people in your network did, newest first, as posts under day headings. The chips filter the
 * loaded posts by kind. Pull down to refresh; it loads more as you scroll.
 */
export function FeedFeature() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const tabBarSpace = useTabBarSpace()
  const { data, fetchNextPage, hasNextPage, isError, isFetching, isFetchingNextPage, refetch } = useFeed()
  const people = useNetwork().data?.people.length
  const [pulled, setPulled] = useState(false)
  const [filter, setFilter] = useState<FeedFilter>(null)
  useDarkStatusBar()
  // A handshake or a closed room shows up when you come back to the tab. A load that already runs is left alone.
  useFocusEffect(
    useCallback(() => {
      void refetch({ cancelRefetch: false })
    }, [refetch]),
  )
  const all = feedItems(data?.pages)
  const items = filter ? all.filter((item) => item.kind === filter) : all

  return (
    <View style={{ backgroundColor: TS.bg, flex: 1 }}>
      <View style={{ paddingBottom: 16, paddingHorizontal: TS_GUTTER, paddingTop: insets.top + 20 }}>
        <TsText accessibilityRole="header" variant="title">
          Feed
        </TsText>
        {people === undefined ? null : (
          <TsText className="text-ts-text-2" style={{ lineHeight: 20, marginTop: 4 }}>
            {`Your network · ${people} ${people === 1 ? 'person' : 'people'}`}
          </TsText>
        )}
        {all.length > 0 ? (
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
            {FEED_FILTERS.map(({ kind, label }) => (
              <TsChip active={filter === kind} key={label} label={label} onPress={() => setFilter(kind)} />
            ))}
          </View>
        ) : null}
      </View>
      <SectionList
        ItemSeparatorComponent={TsDivider}
        ListEmptyComponent={
          <View
            accessibilityLiveRegion="polite"
            style={{ alignItems: 'center', flex: 1, gap: 8, justifyContent: 'center', paddingHorizontal: 32 }}
          >
            {all.length > 0 ? (
              <TsText className="text-center text-ts-text-2">Nothing of this kind yet.</TsText>
            ) : data ? (
              <>
                <TsText className="text-center" variant="heading">
                  No moves yet
                </TsText>
                <TsText className="text-center text-ts-text-2">Meet people at a room. Their moves show up here.</TsText>
                <View style={{ marginTop: 12 }}>
                  <TsButton label="Find a room" onPress={() => router.navigate('/')} />
                </View>
              </>
            ) : isError ? (
              <>
                <TsText className="text-center text-ts-text-2">{"Feed didn't load."}</TsText>
                <View style={{ marginTop: 8 }}>
                  <TsButton label="Retry" onPress={() => void refetch()} small variant="secondary" />
                </View>
              </>
            ) : (
              <TsText className="text-center text-ts-text-2">Loading…</TsText>
            )}
          </View>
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
        renderSectionHeader={({ section }) => (
          <TsHeading
            {...feedHeading(section.title)}
            style={{ paddingBottom: 8, paddingHorizontal: TS_GUTTER, paddingTop: 20 }}
          />
        )}
        sections={feedSections(items)}
        stickySectionHeadersEnabled={false}
      />
    </View>
  )
}
