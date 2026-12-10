import type { TokenMetrics } from '@tailseek/sdk'
import { View } from 'react-native'

import { formatDrawdown } from '@/features/rooms/util/format-stat'
import { TsTag } from '@/features/ui/ui/ts-tag'
import { TsText } from '@/features/ui/ui/ts-text'
import { TS } from '@/features/ui/util/ts-colors'

/**
 * One token of a member's card: the symbol, how long it is held and its share of the bag, then the tier and the facts
 * behind it as small pills. A field the card hides is left out. Never an amount.
 */
export function MemberHolding({ h, last }: { h: Partial<TokenMetrics>; last?: boolean }) {
  const meta = [
    h.holdDays != null ? `${Math.round(h.holdDays)}d held` : null,
    h.portfolioPct != null ? `${Math.round(h.portfolioPct)}% of bag` : null,
  ].filter((p) => p !== null)
  const facts = [
    h.neverSold ? 'Never sold' : null,
    h.vsEntry != null ? `${h.vsEntry.toFixed(1)}x entry` : h.vsEntry === null ? 'Airdrop' : null,
    h.dipBuyer ? 'Dip buyer' : null,
    h.drawdown != null ? `${formatDrawdown(h.drawdown)} drawdown` : null,
  ].filter((f) => f !== null)
  return (
    <View style={{ borderBottomColor: TS.line, borderBottomWidth: last ? 0 : 1, gap: 8, paddingVertical: 12 }}>
      {h.symbol || h.token ? (
        <View>
          <TsText numberOfLines={1} variant="rowTitle">
            {h.symbol || 'Unknown token'}
          </TsText>
          {meta.length > 0 ? <TsText variant="meta">{meta.join(' · ')}</TsText> : null}
        </View>
      ) : meta.length > 0 ? (
        <TsText variant="meta">{meta.join(' · ')}</TsText>
      ) : null}
      {h.tier || facts.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {h.tier ? <TsTag label={h.tier[0].toUpperCase() + h.tier.slice(1)} tone="ice" /> : null}
          {facts.map((f) => (
            <TsTag key={f} label={f} tone="neutral" />
          ))}
        </View>
      ) : null}
    </View>
  )
}
