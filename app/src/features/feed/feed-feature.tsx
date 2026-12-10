import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { RefreshControl, SectionList, View } from 'react-native'

import { useFeed } from '@/features/feed/data-access/use-feed'
import { FeedCard } from '@/features/feed/ui/feed-card'
import { feedItems } from '@/features/feed/util/feed-line'
import { feedSections } from '@/features/feed/util/feed-sections'
import { useNetwork } from '@/features/network/data-access/use-network'
import { TaliIcon } from '@/features/pixel/ui/pixel-art'
import { CoingeckoAttribution } from '@/features/pixel/ui/coingecko-attribution'
import { NightSky } from '@/features/pixel/ui/night-sky'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelHeader } from '@/features/pixel/ui/pixel-header'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'
import { GUTTER } from '@/features/pixel/util/pixel-layout'

function Gap() {
  return <View style={{ height: 8 }} />
}

/**
 * The Feed tab: what the people in your network did, newest first, as cards under day labels. Pull down to refresh; it
 * loads more as you scroll.
 */
export function FeedFeature() {
  const router = useRouter()
  const { data, fetchNextPage, hasNextPage, isError, isFetching, isFetchingNextPage, refetch } = useFeed()
  const people = useNetwork().data?.people.length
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
      <PixelHeader
        subtitle={people === undefined ? undefined : `Your network · ${people} ${people === 1 ? 'person' : 'people'}`}
        title="FEED"
      />
      <SectionList
        ItemSeparatorComponent={Gap}
        ListEmptyComponent={
          <View accessibilityLiveRegion="polite" className="flex-1 items-center justify-center gap-4">
            {data ? <TaliIcon size={96} /> : null}
            <PixelText className="text-center" variant="small">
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
          <View className="items-center gap-3 pt-3">
            {isFetchingNextPage ? (
              <PixelText style={{ color: PX.dim }} variant="small">
                Loading more…
              </PixelText>
            ) : null}
            {items.some((item) => item.kind === 'holding') ? <CoingeckoAttribution /> : null}
          </View>
        }
        contentContainerStyle={{ flexGrow: 1, paddingBottom: 24, paddingHorizontal: GUTTER }}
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
        renderItem={({ item }) => <FeedCard item={item} />}
        renderSectionHeader={({ section }) => (
          <View className="flex-row items-center gap-3" style={{ paddingBottom: 8, paddingTop: 16 }}>
            <PixelText accessibilityRole="header" variant="label">
              {section.title}
            </PixelText>
            <View style={{ backgroundColor: PX.edge, flex: 1, height: 2 }} />
          </View>
        )}
        sections={feedSections(items)}
        stickySectionHeadersEnabled={false}
      />
    </NightSky>
  )
}
