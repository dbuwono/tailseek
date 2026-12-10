import type { TokenDetailResponse } from '@tailseek/sdk'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Linking, ScrollView, Text, View } from 'react-native'

import { ApiError } from '@/features/auth/data-access/api-fetch'
import { formatPrice } from '@/features/holdings/util/quote'
import { shortDate } from '@/features/network/util/met-line'
import { useJoinedRoom } from '@/features/rooms/data-access/use-joined-room'
import { useTokenDetail } from '@/features/token/data-access/use-token-detail'
import { canBuy, jupiterSwapUrl, tokenRoomLine, tokenStatLine } from '@/features/token/util/token-view'
import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'
import { TsButton } from '@/features/ui/ui/ts-button'
import { TsChange } from '@/features/ui/ui/ts-change'
import { TsCoingeckoAttribution } from '@/features/ui/ui/ts-coingecko-attribution'
import { TsHeader } from '@/features/ui/ui/ts-header'
import { TsRoomPoster } from '@/features/ui/ui/ts-room-poster'
import { TsRow } from '@/features/ui/ui/ts-row'
import { TsScreen } from '@/features/ui/ui/ts-screen'
import { TsBone, TsSkeleton, TsSkeletonHeading, TsSkeletonRows } from '@/features/ui/ui/ts-skeleton'
import { TsSectionHeader } from '@/features/ui/ui/ts-section-header'
import { TsState } from '@/features/ui/ui/ts-state'
import { TsTag } from '@/features/ui/ui/ts-tag'
import { TsText } from '@/features/ui/ui/ts-text'
import { TsTokenLogo } from '@/features/ui/ui/ts-token-logo'
import { tapLight } from '@/features/ui/util/haptics'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

/**
 * One event the token was held at, as a row: the poster, the name, and how many held it and when. It opens the room if
 * you are in it, and its numbers if not, as an Explore row does.
 */
function EventRow({ last, room }: { last: boolean; room: TokenDetailResponse['rooms'][number] }) {
  const router = useRouter()
  const member = useJoinedRoom(room.id).data !== undefined
  return (
    <TsRow
      chevron
      last={last}
      leading={<TsRoomPoster name={room.name} roomId={room.id} size={48} />}
      onPress={() => {
        tapLight()
        // ponytail: the room and watch screens live in the Explore stack only, so this lands there from any tab.
        router.push(`/(explore)/${member ? 'room' : 'watch'}/${room.id}`)
      }}
      subtitle={tokenRoomLine(room.holders, shortDate(room.recordedAt))}
      title={room.name}
      trailing={room.demo ? <TsTag label="DEMO" tone="outline" /> : null}
    />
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
 * and those events, each opening its room. For a token you can swap into, a Buy button stays at the bottom above the
 * tab bar and opens Jupiter in the browser, which signs through the phone's wallet.
 */
export function TokenFeature() {
  const { mint } = useLocalSearchParams<{ mint: string }>()
  const router = useRouter()
  const tabBarSpace = useTabBarSpace()
  const { data, error, isPending, refetch } = useTokenDetail(mint)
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
          data.rooms.map((room, i) => <EventRow key={room.id} last={i === data.rooms.length - 1} room={room} />)
        )}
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
              const url = jupiterSwapUrl(data.token)
              if (!url) return
              tapLight()
              void Linking.openURL(url).catch(() => undefined)
            }}
          />
          <TsText className="text-center" variant="meta">
            Swap on Jupiter · signed in your wallet
          </TsText>
        </View>
      ) : null}
    </TsScreen>
  )
}
