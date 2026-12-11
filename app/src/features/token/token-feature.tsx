import type { TokenDetailResponse } from '@tailseek/sdk'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { ScrollView, View } from 'react-native'
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated'

import { ApiError } from '@/features/auth/data-access/api-fetch'
import { shortDate } from '@/features/network/util/met-line'
import { useOpenEventRoom } from '@/features/token/data-access/use-open-event-room'
import { useTokenDetail } from '@/features/token/data-access/use-token-detail'
import { useTokenMarket } from '@/features/token/data-access/use-token-market'
import { useTokenRooms } from '@/features/token/data-access/use-token-rooms'
import { TokenBuyBar } from '@/features/token/ui/token-buy-bar'
import { TokenAboutSection, TokenMarketSection, TokenMarketSkeleton } from '@/features/token/ui/token-market'
import { TokenPriceChart } from '@/features/token/ui/token-price-chart'
import { TokenRoomsHead } from '@/features/token/ui/token-rooms'
import { roomSharePct } from '@/features/token/util/token-stats'
import { canBuy, eventRows, EVENTS_SHOWN, seeAllEventsLabel, tokenRoomLine } from '@/features/token/util/token-view'
import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'
import { TsButton } from '@/features/ui/ui/ts-button'
import { TsCoingeckoAttribution } from '@/features/ui/ui/ts-coingecko-attribution'
import { TsHeader } from '@/features/ui/ui/ts-header'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsRoomPoster } from '@/features/ui/ui/ts-room-poster'
import { TsRow } from '@/features/ui/ui/ts-row'
import { TsScreen } from '@/features/ui/ui/ts-screen'
import { TsSectionHeader } from '@/features/ui/ui/ts-section-header'
import { TsBone, TsSkeleton, TsSkeletonHeading, TsSkeletonRows } from '@/features/ui/ui/ts-skeleton'
import { TsState } from '@/features/ui/ui/ts-state'
import { TsTag } from '@/features/ui/ui/ts-tag'
import { TsText } from '@/features/ui/ui/ts-text'
import { TsTokenLogo } from '@/features/ui/ui/ts-token-logo'
import { tapLight, tapSelection } from '@/features/ui/util/haptics'
import { withoutDemoPrefix } from '@/features/ui/util/poster-look'
import { TS_GUTTER } from '@/features/ui/util/ts-colors'

/**
 * One event the token was held at, as a row: the poster, the name, and how many held it and when. It shrinks a little
 * while pressed and opens the room if you are in it, and its numbers if not. A demo room has the DEMO tag, so its name
 * drops the "DEMO ·" in front.
 */
function EventRow({ last, room }: { last: boolean; room: TokenDetailResponse['rooms'][number] }) {
  const open = useOpenEventRoom(room.id)
  const title = room.demo ? withoutDemoPrefix(room.name) : room.name
  const share = roomSharePct(room)
  const subtitle = `${tokenRoomLine(room.holders, shortDate(room.recordedAt))}${share !== null ? ` · ${share}% of the room` : ''}`
  return (
    <TsPressScale accessibilityLabel={`${title}. ${subtitle}`} accessibilityRole="button" onPress={open} scale={0.98}>
      <TsRow
        chevron
        last={last}
        leading={<TsRoomPoster name={room.name} roomId={room.id} size={48} />}
        subtitle={subtitle}
        title={title}
        trailing={room.demo ? <TsTag label="DEMO" tone="outline" /> : null}
      />
    </TsPressScale>
  )
}

/** The shape of the page, so nothing jumps when the token arrives. */
function TokenSkeleton() {
  return (
    <TsSkeleton label="Loading token" style={{ flex: 1, overflow: 'hidden' }}>
      <View style={{ gap: 16, paddingHorizontal: TS_GUTTER, paddingTop: 8 }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
          <TsBone size={56} />
          <TsBone line={28} width={96} />
        </View>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
          <TsBone line={44} width={168} />
          <TsBone line={20} width={56} />
        </View>
        <TsBone height={152} radius={16} width="100%" />
      </View>
      <TsSkeletonHeading />
      <TsSkeletonRows count={3} leading={48} leadingRadius={12} />
    </TsSkeleton>
  )
}

/** Everything needed to decide on a token in one scroll; the Buy bar takes the place of the hidden tab bar. */
export function TokenFeature() {
  const { mint } = useLocalSearchParams<{ mint: string }>()
  const router = useRouter()
  const tabBarSpace = useTabBarSpace()
  const { data, error, isPending, refetch } = useTokenDetail(mint)
  const market = useTokenMarket(mint)
  const [open, setOpen] = useState(false)
  const more = useTokenRooms(mint, data?.nextCursor ?? null, open)
  const back = () => router.back()

  if (!data) {
    const missing = error instanceof ApiError && error.code === 'not_found'
    return (
      <TsScreen>
        <TsHeader onBack={back} title={isPending ? undefined : 'Token'} />
        {isPending ? (
          <TokenSkeleton />
        ) : missing ? (
          <TsState kind="empty" text="No one holds this at an event yet." />
        ) : (
          <TsState kind="error" onRetry={() => void refetch()} text="Token didn't load." />
        )}
      </TsScreen>
    )
  }

  const symbol = data.symbol || 'Unknown token'
  const buy = canBuy(data.token, data.symbol)
  // The open rooms already lead the section.
  const live = new Set(data.liveRooms?.map((room) => room.id))
  const listed = eventRows(data.rooms, more.data?.pages.map((page) => page.rooms) ?? [], true).filter(
    (room) => !live.has(room.id),
  )
  const rooms = open ? listed : listed.slice(0, EVENTS_SHOWN)
  const seeAll = !open && (listed.length > EVENTS_SHOWN || !!data.nextCursor)
  // Until its first page is in, the paged list still has more to bring.
  const loadMore = open && !!data.nextCursor && (more.hasNextPage || !more.data)
  const info = market.data?.market ?? null
  return (
    <TsScreen>
      <TsHeader onBack={back} />
      <ScrollView contentContainerStyle={{ paddingBottom: buy ? 16 : tabBarSpace }} style={{ flex: 1 }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12, padding: TS_GUTTER, paddingTop: 8 }}>
          <TsTokenLogo size={56} symbol={data.symbol ?? undefined} uri={data.quote?.imageUrl} />
          <TsText accessibilityRole="header" numberOfLines={1} style={{ flex: 1 }} variant="heading">
            {symbol}
          </TsText>
        </View>
        <TokenPriceChart mint={mint} quote={data.quote} />
        {market.isPending ? (
          <View style={{ paddingTop: 20 }}>
            <TokenMarketSkeleton />
          </View>
        ) : info ? (
          <TokenMarketSection market={info} />
        ) : null}
        <TokenRoomsHead data={data} />
        {rooms.length > 0 ? <TsSectionHeader small title={live.size > 0 ? 'More events' : 'Events this week'} /> : null}
        {rooms.map((room, i) => (
          // The rows "See all" and "Load more" add rise in; the first 5 are there from the start.
          <Animated.View
            entering={i < EVENTS_SHOWN ? undefined : FadeInDown.duration(220).reduceMotion(ReduceMotion.System)}
            key={room.id}
          >
            <EventRow last={i === rooms.length - 1 && !seeAll && !loadMore} room={room} />
          </Animated.View>
        ))}
        {seeAll ? (
          <TsPressScale
            accessibilityRole="button"
            onPress={() => {
              tapSelection()
              setOpen(true)
            }}
            scale={0.98}
          >
            <TsRow chevron last title={seeAllEventsLabel(Math.max(data.events, data.rooms.length))} />
          </TsPressScale>
        ) : null}
        {loadMore ? (
          <View style={{ alignItems: 'center', justifyContent: 'center', minHeight: 68 }}>
            {more.isFetching ? (
              <TsText accessibilityLiveRegion="polite" variant="meta">
                Loading events…
              </TsText>
            ) : (
              <TsButton
                label={more.isError ? 'Retry' : 'Load more'}
                onPress={() => {
                  tapLight()
                  void (more.data ? more.fetchNextPage() : more.refetch())
                }}
                small
                variant="secondary"
              />
            )}
          </View>
        ) : null}
        <TokenAboutSection market={info} mint={mint} />
        {/* The one CoinGecko credit on this page: price, chart, market and pool data all come from it. */}
        <View style={{ paddingTop: 16 }}>
          <TsCoingeckoAttribution />
        </View>
      </ScrollView>
      {buy ? <TokenBuyBar mint={mint} quote={data.quote} symbol={data.symbol} /> : null}
    </TsScreen>
  )
}
