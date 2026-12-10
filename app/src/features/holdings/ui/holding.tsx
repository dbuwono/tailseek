import type { TokenMetrics } from '@tailseek/sdk'
import { View } from 'react-native'

import { PixelChip } from '@/features/pixel/ui/pixel-chip'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { formatDrawdown } from '@/features/rooms/util/format-stat'

type Fact = { label: string; tone?: 'gold' | 'green' | 'plain' }

/** One token of a card: its symbol, then its tier and the numbers behind it as chips. */
export function Holding({ h }: { h: Partial<TokenMetrics> }) {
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
      {h.symbol || h.token ? <PixelText>{h.symbol || 'Unknown token'}</PixelText> : null}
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
