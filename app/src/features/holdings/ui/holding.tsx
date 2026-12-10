import type { TokenMetrics, TokenQuote } from '@tailseek/sdk'
import { Image, View } from 'react-native'

import { PixelChip } from '@/features/pixel/ui/pixel-chip'
import { quoteLabel, quoteTone } from '@/features/holdings/util/quote'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { formatDrawdown } from '@/features/rooms/util/format-stat'

type Fact = { label: string; tone?: 'gold' | 'green' | 'plain' }

/**
 * One token of a card: its symbol, then its tier and the numbers behind it as chips. With a quote, the logo sits
 * before the symbol and the market price with its 24 h change after it.
 */
export function Holding({ h, quote }: { h: Partial<TokenMetrics>; quote?: TokenQuote }) {
  const price = quote ? quoteLabel(quote) : null
  const facts = [
    h.tier ? { label: h.tier.toUpperCase(), tone: 'gold' } : null,
    h.holdDays != null ? { label: `${Math.round(h.holdDays)}d held` } : null,
    h.portfolioPct != null ? { label: `${Math.round(h.portfolioPct)}% of bag` } : null,
    h.drawdown != null ? { label: `${formatDrawdown(h.drawdown)} drawdown` } : null,
    h.vsEntry != null ? { label: `${h.vsEntry.toFixed(1)}x entry` } : h.vsEntry === null ? { label: 'Airdrop' } : null,
    h.dipBuyer ? { label: 'Dip buyer', tone: 'green' } : null,
    h.neverSold ? { label: 'Never sold', tone: 'green' } : null,
  ].filter((f): f is Fact => f !== null)
  return (
    <View className="gap-2">
      {h.symbol || h.token ? (
        <View className="flex-row items-center gap-2">
          {quote?.imageUrl ? (
            <Image
              accessibilityIgnoresInvertColors
              source={{ uri: quote.imageUrl }}
              style={{ height: 16, width: 16 }}
            />
          ) : null}
          <PixelText numberOfLines={1} style={{ flex: 1 }}>
            {h.symbol || 'Unknown token'}
          </PixelText>
          {quote && price ? <PixelChip label={price} tone={quoteTone(quote.change24hPct)} /> : null}
        </View>
      ) : null}
      {facts.length > 0 ? (
        <View className="flex-row flex-wrap gap-2">
          {facts.map((f) => (
            <PixelChip key={f.label} label={f.label} tone={f.tone} />
          ))}
        </View>
      ) : null}
    </View>
  )
}
