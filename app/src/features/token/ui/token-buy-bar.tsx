import type { TokenQuote } from '@tailseek/sdk'
import { openApplication } from 'expo-intent-launcher'
import { Linking, View } from 'react-native'
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated'

import { useMyCard } from '@/features/card/data-access/use-my-card'
import { formatPrice } from '@/features/holdings/util/quote'
import { jupiterSwapUrl, SEEKER_WALLET } from '@/features/token/util/token-view'
import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'
import { TsButton } from '@/features/ui/ui/ts-button'
import { TsChange } from '@/features/ui/ui/ts-change'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapLight } from '@/features/ui/util/haptics'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

type TokenBuyBarProps = { mint: string; quote: TokenQuote | null; symbol: string }

/** Buy and Sell only open the wallet: the swap is made and signed there, never in this app. */
export function TokenBuyBar({ mint, quote, symbol }: TokenBuyBarProps) {
  const space = useTabBarSpace()
  const holds = useMyCard().data?.holdings.some((holding) => holding.token === mint) ?? false
  const swap = (side: 'buy' | 'sell') => {
    tapLight()
    try {
      openApplication(SEEKER_WALLET)
    } catch {
      // Not a Seeker: swap on Jupiter in the browser instead.
      const url = jupiterSwapUrl(mint, side)
      if (url) void Linking.openURL(url).catch(() => undefined)
    }
  }
  return (
    <Animated.View
      entering={FadeInDown.duration(240).reduceMotion(ReduceMotion.System)}
      style={{
        alignItems: 'center',
        backgroundColor: TS.bg,
        borderTopColor: TS.line,
        borderTopWidth: 1,
        flexDirection: 'row',
        gap: 12,
        paddingBottom: space,
        paddingHorizontal: TS_GUTTER,
        paddingTop: 12,
      }}
    >
      {quote?.priceUsd != null ? (
        <View accessible style={{ alignItems: 'flex-start', flexShrink: 1, gap: 2 }}>
          <TsText numberOfLines={1} style={{ fontVariant: ['tabular-nums'] }} variant="price">
            {formatPrice(quote.priceUsd)}
          </TsText>
          {quote.change24hPct != null ? <TsChange pct={quote.change24hPct} /> : null}
        </View>
      ) : null}
      <View style={{ flex: 1, flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
        {holds ? (
          <View style={{ flex: 1, maxWidth: 132 }}>
            <TsButton
              accessibilityLabel={`Sell ${symbol}`}
              label="Sell"
              onPress={() => swap('sell')}
              variant="secondary"
            />
          </View>
        ) : null}
        <View style={{ flex: 1, maxWidth: holds ? 132 : 220 }}>
          <TsButton accessibilityLabel={`Buy ${symbol}`} label="Buy" onPress={() => swap('buy')} />
        </View>
      </View>
    </Animated.View>
  )
}
