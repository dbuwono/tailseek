import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { FlatList, RefreshControl, View } from 'react-native'

import { useFeed } from '@/features/feed/data-access/use-feed'
import { FeedRow } from '@/features/feed/ui/feed-row'
import { feedItems } from '@/features/feed/util/feed-line'
import { NetworkSeparator } from '@/features/network/ui/network-row'
import { CoingeckoAttribution } from '@/features/pixel/ui/coingecko-attribution'
import { NightSky } from '@/features/pixel/ui/night-sky'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelHeader } from '@/features/pixel/ui/pixel-header'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'
import { GUTTER } from '@/features/pixel/util/pixel-layout'

/** The Feed tab: what the people in your network did, newest first. Pull down to refresh; it loads more as you scroll. */
export function FeedFeature() {
  const router = useRouter()
  const { data, fetchNextPage, hasNextPage, isError, isFetching, isFetchingNextPage, refetch } = useFeed()
  const [pulled, setPulled] = useState(false)
  // A handshake or a closed room shows up when you come back to the tab. A load that already runs is left alone.
  useFocusEffect(
    useCallback(() => {
      void refetch({ cancelRefetch: false })
    }, [refetch]),
  )
  const items = feedItems(data?.pages)

  return (
    <NightSky>
      <PixelHeader title="FEED" />
      <FlatList
        ItemSeparatorComponent={NetworkSeparator}
        ListEmptyComponent={
          <View accessibilityLiveRegion="polite" className="gap-3 py-3">
            <PixelText variant="small">
              {data ? 'Meet people at a room. Their moves show up here.' : isError ? "Feed didn't load." : 'Loading…'}
            </PixelText>
            {data ? (
              <PixelButton label="FIND A ROOM" onPress={() => router.navigate('/')} />
            ) : isError ? (
              <PixelButton label="RETRY" onPress={() => void refetch()} variant="secondary" />
            ) : null}
          </View>
        }
        ListFooterComponent={
          <View className="gap-3 pt-3">
            {isFetchingNextPage ? (
              <PixelText className="text-center" style={{ color: PX.dim }} variant="small">
                Loading more…
              </PixelText>
            ) : null}
            {items.some((item) => item.kind === 'holding') ? <CoingeckoAttribution /> : null}
          </View>
        }
        contentContainerStyle={{ paddingBottom: 24, paddingHorizontal: GUTTER }}
        data={items}
        keyExtractor={(item) => item.id}
        onEndReached={() => {
          if (hasNextPage && !isFetching) void fetchNextPage()
        }}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl
            colors={[PX.amber, PX.magenta]}
            onRefresh={() => {
              setPulled(true)
              void refetch().finally(() => setPulled(false))
            }}
            progressBackgroundColor={PX.panel}
            refreshing={pulled}
            tintColor={PX.amber}
          />
        }
        renderItem={({ item }) => <FeedRow item={item} />}
      />
    </NightSky>
  )
}
