import type { IndexToken, TopToken } from '@tailseek/sdk'
import { useRouter } from 'expo-router'
import { useRef } from 'react'
import { ScrollView, View } from 'react-native'
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated'

import { useIrlIndex } from '@/features/discover/data-access/use-irl-index'
import { useTopTokens } from '@/features/discover/data-access/use-top-tokens'
import { MovementBadge } from '@/features/discover/ui/movement-badge'
import { movementSpoken } from '@/features/discover/util/irl-index'
import { heldLine, topCardLabel } from '@/features/discover/util/top-token-label'
import { useOpenToken } from '@/features/token/data-access/use-open-token'
import { TsBlip } from '@/features/ui/ui/ts-blip'
import { TsCard } from '@/features/ui/ui/ts-card'
import { TsChange } from '@/features/ui/ui/ts-change'
import { TsCoingeckoAttribution } from '@/features/ui/ui/ts-coingecko-attribution'
import { TsEmptyLine } from '@/features/ui/ui/ts-empty-line'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsPrice } from '@/features/ui/ui/ts-price'
import { TsSectionLink } from '@/features/ui/ui/ts-section-link'
import { TsBone, TsSkeleton } from '@/features/ui/ui/ts-skeleton'
import { TsText } from '@/features/ui/ui/ts-text'
import { TsTokenLogo } from '@/features/ui/ui/ts-token-logo'
import { tapSelection } from '@/features/ui/util/haptics'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

const MAX_TOP = 10
const CARD_WIDTH = 168
const CARD_HEIGHT = 172
const GAP = 12
const CARD = { alignItems: 'stretch', flexDirection: 'column', gap: 0, height: CARD_HEIGHT, padding: 14 } as const

type HeroToken = TopToken & Partial<Pick<IndexToken, 'delta' | 'movement'>>

function TokenCard({ rank, token }: { rank: number; token: HeroToken }) {
  const { change24hPct = null, imageUrl, priceUsd = null } = token.quote ?? {}
  const openToken = useOpenToken()
  const moved = token.movement ? { delta: token.delta ?? 0, movement: token.movement } : null
  return (
    <TsPressScale
      scale={0.98}
      accessibilityLabel={[topCardLabel(rank, token), ...(moved ? [movementSpoken(moved)] : [])].join(', ')}
      accessibilityRole="button"
      onPress={() => openToken(token.token)}
    >
      <TsCard style={[CARD, { width: CARD_WIDTH }]}>
        <View style={{ alignItems: 'flex-start', flexDirection: 'row', justifyContent: 'space-between' }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
            <TsText
              className="font-display-extrabold"
              style={{ color: rank === 1 ? TS.accent : TS.text, fontSize: 40, letterSpacing: -1.4, lineHeight: 44 }}
            >
              {rank}
            </TsText>
            {moved ? <MovementBadge delay={rank * 50 + 200} token={moved} /> : null}
          </View>
          <TsTokenLogo size={44} symbol={token.symbol} uri={imageUrl} />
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

function Skeleton() {
  return (
    <TsSkeleton
      label="Loading top tokens"
      style={{ flexDirection: 'row', gap: GAP, overflow: 'hidden', paddingHorizontal: TS_GUTTER }}
    >
      {[0, 1, 2].map((i) => (
        <TsCard key={i} style={[CARD, { boxShadow: undefined, width: CARD_WIDTH }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <TsBone height={40} width={28} />
            <TsBone size={44} />
          </View>
          <View style={{ flex: 1 }} />
          <TsBone height={16} width={72} />
          <TsBone height={12} style={{ marginTop: 8 }} width={112} />
          <TsBone height={12} style={{ marginBottom: 4, marginTop: 12 }} width={88} />
        </TsCard>
      ))}
    </TsSkeleton>
  )
}

/** Keep the room list usable even if the ranking is empty or fails to load. */
export function TopAtEvents() {
  const router = useRouter()
  const index = useIrlIndex()
  const ranked = index.data?.tokens ?? []
  const fallback = useTopTokens(!index.isPending && ranked.length === 0)
  const data = ranked.length > 0 ? index.data : fallback.data
  const tokens: HeroToken[] = data?.tokens.slice(0, MAX_TOP) ?? []
  const isPending = index.isPending || (ranked.length === 0 && fallback.isPending)
  const at = useRef(0)
  return (
    <View style={{ paddingBottom: 4, paddingTop: 16 }}>
      <View style={{ gap: 2, paddingBottom: 12, paddingHorizontal: TS_GUTTER }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
          <TsText accessibilityRole="header" variant="heading">
            IRL Index
          </TsText>
          <TsBlip />
          <View style={{ flex: 1 }} />
          {index.isSuccess && ranked.length > 0 ? (
            <TsSectionLink accessibilityLabel="See the full index" onPress={() => router.push('/index-week')} />
          ) : null}
        </View>
        <TsText variant="meta">
          {`This week at Solana events${data?.demo && tokens.length > 0 ? ' · Includes demo data' : ''}`}
        </TsText>
      </View>
      {isPending ? (
        <Skeleton />
      ) : tokens.length === 0 ? (
        <TsEmptyLine text="Join a room to see what people hold." />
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
