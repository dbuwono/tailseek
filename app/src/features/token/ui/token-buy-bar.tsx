import type { TokenQuote } from '@tailseek/sdk'
import { useState } from 'react'
import { View } from 'react-native'
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated'

import { tradeLabel } from '@/features/token/util/token-view'
import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'
import { TsButton } from '@/features/ui/ui/ts-button'
import { usePayWallet } from '@/features/trade/data-access/use-pay-wallet'
import { TradeSheet } from '@/features/trade/trade-sheet'
import { tapLight } from '@/features/ui/util/haptics'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

type TokenBuyBarProps = { mint: string; quote: TokenQuote | null; symbol: string | null }

/** Sell stays in place but disabled without a balance of the token, so the bar never changes shape. */
export function TokenBuyBar({ mint, quote, symbol }: TokenBuyBarProps) {
  const space = useTabBarSpace()
  const [side, setSide] = useState<'buy' | 'sell' | null>(null)
  const holds = (usePayWallet(mint).data?.amount ?? 0n) > 0n
  const open = (next: 'buy' | 'sell') => {
    tapLight()
    setSide(next)
  }
  return (
    <>
      <Animated.View
        entering={FadeInDown.duration(240).reduceMotion(ReduceMotion.System)}
        style={{
          backgroundColor: TS.bg,
          borderTopColor: TS.line,
          borderTopWidth: 1,
          paddingBottom: space,
          paddingHorizontal: TS_GUTTER,
          paddingTop: 12,
        }}
      >
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <TsButton label={tradeLabel('buy', symbol)} onPress={() => open('buy')} />
          </View>
          <View style={{ flex: 1 }}>
            <TsButton
              disabled={!holds}
              label={tradeLabel('sell', symbol)}
              onPress={() => open('sell')}
              variant="secondary"
            />
          </View>
        </View>
      </Animated.View>
      {side ? (
        <TradeSheet
          change24hPct={quote?.change24hPct}
          imageUrl={quote?.imageUrl}
          mint={mint}
          onClose={() => setSide(null)}
          priceUsd={quote?.priceUsd}
          side={side}
          symbol={symbol}
        />
      ) : null}
    </>
  )
}
