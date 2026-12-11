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

/** Opens the Seeker Wallet, where the swap is made and signed; Jupiter in the browser on a phone without it. */
function openSwap(mint: string, side: 'buy' | 'sell') {
  try {
    openApplication(SEEKER_WALLET)
  } catch {
    const url = jupiterSwapUrl(mint, side)
    if (url) void Linking.openURL(url).catch(() => undefined)
  }
}

/** Sell stays in place but disabled without the token on your card, so the bar never changes shape. */
export function TokenBuyBar({ mint, quote, symbol }: TokenBuyBarProps) {
  const space = useTabBarSpace()
  const holds = useMyCard().data?.holdings.some((holding) => holding.token === mint) ?? false
  const onBuy = () => {
    tapLight()
    openSwap(mint, 'buy')
  }
  const onSell = () => {
    tapLight()
    openSwap(mint, 'sell')
  }
  return (
    <Animated.View
      entering={FadeInDown.duration(240).reduceMotion(ReduceMotion.System)}
      style={{
        backgroundColor: TS.bg,
        borderTopColor: TS.line,
        borderTopWidth: 1,
        gap: 10,
        paddingBottom: space,
        paddingHorizontal: TS_GUTTER,
        paddingTop: 12,
      }}
    >
      {quote?.priceUsd != null ? (
        <View accessible style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
          <TsText numberOfLines={1} style={{ fontVariant: ['tabular-nums'] }} variant="price">
            {formatPrice(quote.priceUsd)}
          </TsText>
          {quote.change24hPct != null ? <TsChange pct={quote.change24hPct} /> : null}
          {quote.change24hPct != null ? <TsText variant="meta">24H</TsText> : null}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <TsButton label={`Buy ${symbol}`} onPress={onBuy} />
        </View>
        <View style={{ flex: 1 }}>
          <TsButton disabled={!holds} label={`Sell ${symbol}`} onPress={onSell} variant="secondary" />
        </View>
      </View>
    </Animated.View>
  )
}
