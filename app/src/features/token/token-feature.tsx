import type { TokenDetailResponse } from '@tailseek/sdk'
import { openApplication } from 'expo-intent-launcher'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { Linking, ScrollView, Text, View } from 'react-native'
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated'

import { ApiError } from '@/features/auth/data-access/api-fetch'
import { formatPrice } from '@/features/holdings/util/quote'
import { shortDate } from '@/features/network/util/met-line'
import { useOpenEventRoom } from '@/features/token/data-access/use-open-event-room'
import { useTokenDetail } from '@/features/token/data-access/use-token-detail'
import { useTokenRooms } from '@/features/token/data-access/use-token-rooms'
import {
  canBuy,
  eventRows,
  EVENTS_SHOWN,
  jupiterSwapUrl,
  SEEKER_WALLET,
  seeAllEventsLabel,
  tokenRoomLine,
  tokenStatLine,
} from '@/features/token/util/token-view'
import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'
import { TsButton } from '@/features/ui/ui/ts-button'
import { TsChange } from '@/features/ui/ui/ts-change'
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
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

/**
 * One event the token was held at, as a row: the poster, the name, and how many held it and when. It shrinks a little
 * while pressed and opens the room if you are in it, and its numbers if not. A demo room has the DEMO tag, so its name
 * drops the "DEMO ·" in front.
 */
function EventRow({ last, room }: { last: boolean; room: TokenDetailResponse['rooms'][number] }) {
  const open = useOpenEventRoom(room.id)
  const title = room.demo ? withoutDemoPrefix(room.name) : room.name
  const subtitle = tokenRoomLine(room.holders, shortDate(room.recordedAt))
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

/** The page while the token loads: the logo and symbol, the big price, the stat line and three events. */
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
        <TsBone line={22} width="72%" />
      </View>
      <TsSkeletonHeading />
      <TsSkeletonRows count={3} leading={48} leadingRadius={12} />
    </TsSkeleton>
  )
}

/**
 * A token at events: the logo, the symbol, the price and its 24 h change; how many people hold it at how many events;
 * and those events, each opening its room: 5 of them, then "See all" opens the list in place and "Load more" brings the
 * next 20. For a token you can swap into, a Buy button stays at the bottom above the
 * tab bar and opens Jupiter in the browser, which signs through the phone's wallet.
 */
export function TokenFeature() {
  const { mint } = useLocalSearchParams<{ mint: string }>()
  const router = useRouter()
  const tabBarSpace = useTabBarSpace()
  const { data, error, isPending, refetch } = useTokenDetail(mint)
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

  const { change24hPct = null, imageUrl, priceUsd = null } = data.quote ?? {}
  const symbol = data.symbol || 'Unknown token'
  const [whole, decimals] = priceUsd != null ? formatPrice(priceUsd).split('.') : []
  const buy = canBuy(data.token, data.symbol)
  const rooms = eventRows(data.rooms, more.data?.pages.map((page) => page.rooms) ?? [], open)
  const seeAll = !open && data.rooms.length > EVENTS_SHOWN
  // Until its first page is in, the paged list still has more to bring.
  const loadMore = open && !!data.nextCursor && (more.hasNextPage || !more.data)
  return (
    <TsScreen>
      <TsHeader onBack={back} />
      <ScrollView contentContainerStyle={{ paddingBottom: buy ? 16 : tabBarSpace }} style={{ flex: 1 }}>
        <View style={{ gap: 16, paddingHorizontal: TS_GUTTER, paddingTop: 8 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
            <TsTokenLogo size={56} uri={imageUrl} />
            <TsText accessibilityRole="header" numberOfLines={1} style={{ flex: 1 }} variant="heading">
              {symbol}
            </TsText>
          </View>
          {priceUsd != null || change24hPct != null ? (
            <View style={{ alignItems: 'baseline', flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {whole ? (
                <TsText
                  adjustsFontSizeToFit
                  className="font-display-extrabold"
                  numberOfLines={1}
                  style={{ flexShrink: 1, fontSize: 40, letterSpacing: -1.4, lineHeight: 44 }}
                >
                  {whole}
                  {/* A plain nested Text keeps the size and weight; only the colour dims. */}
                  {decimals ? <Text style={{ color: TS.text2 }}>{`.${decimals}`}</Text> : null}
                </TsText>
              ) : null}
              {change24hPct != null ? <TsChange pct={change24hPct} /> : null}
            </View>
          ) : null}
          <TsText className="text-ts-text-2">
            {`${tokenStatLine(data)}${data.demo ? ' · Includes demo data' : ''}`}
          </TsText>
        </View>
        <TsSectionHeader title="At these events" />
        {data.rooms.length === 0 ? (
          <TsText style={{ paddingHorizontal: TS_GUTTER }} variant="meta">
            No public event to show.
          </TsText>
        ) : (
          rooms.map((room, i) => (
            // The rows "See all" and "Load more" add rise in; the first 5 are there from the start.
            <Animated.View
              entering={i < EVENTS_SHOWN ? undefined : FadeInDown.duration(220).reduceMotion(ReduceMotion.System)}
              key={room.id}
            >
              <EventRow last={i === rooms.length - 1 && !seeAll && !loadMore} room={room} />
            </Animated.View>
          ))
        )}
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
        {data.quote ? <TsCoingeckoAttribution /> : null}
      </ScrollView>
      {buy ? (
        <View
          style={{
            backgroundColor: TS.bg,
            borderTopColor: TS.line,
            borderTopWidth: 1,
            gap: 8,
            paddingBottom: tabBarSpace,
            paddingHorizontal: TS_GUTTER,
            paddingTop: 12,
          }}
        >
          <TsButton
            label={`Buy ${symbol}`}
            onPress={() => {
              tapLight()
              try {
                openApplication(SEEKER_WALLET)
              } catch {
                // Not a Seeker: swap on Jupiter in the browser instead.
                const url = jupiterSwapUrl(data.token)
                if (url) void Linking.openURL(url).catch(() => undefined)
              }
            }}
          />
          <TsText className="text-center" variant="meta">
            Swap in your Seeker Wallet
          </TsText>
        </View>
      ) : null}
    </TsScreen>
  )
}
