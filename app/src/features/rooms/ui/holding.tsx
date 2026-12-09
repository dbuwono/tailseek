import type { TokenMetrics } from '@tailseek/sdk'
import { View } from 'react-native'

import { PixelText } from '@/features/pixel/ui/pixel-text'
import { tierLabel } from '@/features/card/util/card-view'
import { formatDays } from '@/features/rooms/util/format-stat'

/** One token of a card: its symbol, then its tier and the numbers behind it. */
export function Holding({ h }: { h: Partial<TokenMetrics> }) {
  const facts = [
    h.tier ? tierLabel(h.tier) : null,
    h.holdDays != null ? `${formatDays(h.holdDays)}d held` : null,
    h.portfolioPct != null ? `${h.portfolioPct.toFixed(1)}% of portfolio` : null,
    h.drawdown != null ? `${h.drawdown.toFixed(1)}% drawdown` : null,
    h.vsEntry != null ? `${h.vsEntry.toFixed(1)}x vs entry` : h.vsEntry === null ? 'Free (airdrop)' : null,
    h.dipBuyer ? 'Dip buyer' : null,
    h.neverSold ? 'Never sold' : null,
  ].filter((f): f is string => f !== null)
  return (
    <View className="gap-1">
      {h.symbol ? <PixelText>{h.symbol}</PixelText> : null}
      {facts.length > 0 ? <PixelText variant="small">{facts.join(' · ')}</PixelText> : null}
    </View>
  )
}
