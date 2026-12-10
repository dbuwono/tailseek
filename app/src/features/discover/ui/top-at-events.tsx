import type { TopToken } from '@tailseek/sdk'
import { useEffect, useRef } from 'react'
import { ScrollView, View } from 'react-native'
import Animated, {
  FadeInDown,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'

import { useTopTokens } from '@/features/discover/data-access/use-top-tokens'
import { heldLine, topCardLabel } from '@/features/discover/util/top-token-label'
import { useOpenToken } from '@/features/token/data-access/use-open-token'
import { TsBlip } from '@/features/ui/ui/ts-blip'
import { TsCard } from '@/features/ui/ui/ts-card'
import { TsChange } from '@/features/ui/ui/ts-change'
import { TsCoingeckoAttribution } from '@/features/ui/ui/ts-coingecko-attribution'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsPrice } from '@/features/ui/ui/ts-price'
import { TsText } from '@/features/ui/ui/ts-text'
import { TsTokenLogo } from '@/features/ui/ui/ts-token-logo'
import { tapSelection } from '@/features/ui/util/haptics'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

const MAX_TOP = 10
const CARD_WIDTH = 168
const CARD_HEIGHT = 172
const GAP = 12
const CARD = { alignItems: 'stretch', flexDirection: 'column', gap: 0, height: CARD_HEIGHT, padding: 14 } as const

/**
 * One token of the hero: its rank as a big numeral with the logo across from it, the symbol, how many people hold it at
 * how many events, the 24 h change across from the symbol and the price under them, when CoinGecko knows them. The whole card is one button that
 * opens the token; a screen reader hears it as one line.
 */
function TokenCard({ rank, token }: { rank: number; token: TopToken }) {
  const { change24hPct = null, imageUrl, priceUsd = null } = token.quote ?? {}
  const openToken = useOpenToken()
  return (
    <TsPressScale
      scale={0.98}
      accessibilityLabel={topCardLabel(rank, token)}
      accessibilityRole="button"
      onPress={() => openToken(token.token)}
    >
      <TsCard style={[CARD, { width: CARD_WIDTH }]}>
        <View style={{ alignItems: 'flex-start', flexDirection: 'row', justifyContent: 'space-between' }}>
          <TsText
            className="font-display-extrabold"
            style={{ color: rank === 1 ? TS.accent : TS.text, fontSize: 40, letterSpacing: -1.4, lineHeight: 44 }}
          >
            {rank}
          </TsText>
          <TsTokenLogo size={44} uri={imageUrl} />
        </View>
        <View style={{ flex: 1 }} />
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
          <TsText numberOfLines={1} style={{ flexShrink: 1, fontSize: 17, lineHeight: 22 }} variant="rowTitle">
            {token.symbol || 'Unknown token'}
          </TsText>
          <View style={{ flex: 1 }} />
          {change24hPct != null ? <TsChange pct={change24hPct} /> : null}
        </View>
        <TsText numberOfLines={1} variant="meta">
          {heldLine(token)}
        </TsText>
        {/* The line keeps its height with no quote, so the symbols of all cards stand on one line. */}
        <View style={{ height: 20, marginTop: 8 }}>{priceUsd != null ? <TsPrice usd={priceUsd} /> : null}</View>
      </TsCard>
    </TsPressScale>
  )
}

/** Three grey cards while the tokens load. They breathe slowly; with Reduce Motion they stand still. */
function Skeleton() {
  const reduce = useReducedMotion()
  const dim = useSharedValue(1)
  useEffect(() => {
    if (!reduce) dim.set(withRepeat(withTiming(0.5, { duration: 800 }), -1, true))
  }, [dim, reduce])
  const breathing = useAnimatedStyle(() => ({ opacity: dim.get() }))
  const bar = { backgroundColor: TS.fill2, borderRadius: 6 }
  return (
    <Animated.View
      accessibilityLabel="Loading top tokens"
      accessible
      style={[{ flexDirection: 'row', gap: GAP, overflow: 'hidden', paddingHorizontal: TS_GUTTER }, breathing]}
    >
      {[0, 1, 2].map((i) => (
        <TsCard key={i} style={[CARD, { boxShadow: undefined, width: CARD_WIDTH }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <View style={[bar, { height: 40, width: 28 }]} />
            <View style={[bar, { borderRadius: 22, height: 44, width: 44 }]} />
          </View>
          <View style={{ flex: 1 }} />
          <View style={[bar, { height: 16, width: 72 }]} />
          <View style={[bar, { height: 12, marginTop: 8, width: 112 }]} />
          <View style={[bar, { height: 12, marginBottom: 4, marginTop: 12, width: 88 }]} />
        </TsCard>
      ))}
    </Animated.View>
  )
}

/**
 * The hero of Explore: the tokens people hold at the most events of the last 7 days, as a row of large cards that
 * snaps card by card and ticks when it lands on another one. The cards rise in when they load. While it loads it is a
 * skeleton; with no token, or on an error, it is one quiet line, so it never holds the rooms back. "Data provided by
 * CoinGecko" stands under the cards when any of them shows a price.
 */
export function TopAtEvents() {
  const { data, isPending } = useTopTokens()
  const tokens = data?.tokens.slice(0, MAX_TOP) ?? []
  const at = useRef(0)
  return (
    <View style={{ paddingBottom: 4, paddingTop: 16 }}>
      <View style={{ gap: 2, paddingBottom: 12, paddingHorizontal: TS_GUTTER }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
          <TsText accessibilityRole="header" variant="heading">
            Top at events
          </TsText>
          <TsBlip />
        </View>
        <TsText variant="meta">
          {`Held by people at events this week${data?.demo && tokens.length > 0 ? ' · Includes demo data' : ''}`}
        </TsText>
      </View>
      {isPending ? (
        <Skeleton />
      ) : tokens.length === 0 ? (
        <TsText className="text-ts-text-2" style={{ paddingHorizontal: TS_GUTTER }}>
          Join a room to see what people hold.
        </TsText>
      ) : (
        <ScrollView
          contentContainerStyle={{ gap: GAP, paddingBottom: 12, paddingHorizontal: TS_GUTTER, paddingTop: 2 }}
          decelerationRate="fast"
          horizontal
          onMomentumScrollEnd={(e) => {
            const index = Math.round(e.nativeEvent.contentOffset.x / (CARD_WIDTH + GAP))
            if (index !== at.current) tapSelection()
            at.current = index
          }}
          showsHorizontalScrollIndicator={false}
          snapToInterval={CARD_WIDTH + GAP}
        >
          {tokens.map((token, i) => (
            <Animated.View
              entering={FadeInDown.delay(i * 50)
                .duration(280)
                .reduceMotion(ReduceMotion.System)}
              key={token.token}
            >
              <TokenCard rank={i + 1} token={token} />
            </Animated.View>
          ))}
        </ScrollView>
      )}
      {tokens.some((t) => t.quote) ? <TsCoingeckoAttribution /> : null}
    </View>
  )
}
