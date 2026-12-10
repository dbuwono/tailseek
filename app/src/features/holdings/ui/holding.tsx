import type { Tier, TokenMetrics, TokenQuote } from '@tailseek/sdk'
import { View } from 'react-native'

import { formatDrawdown, formatSignedPct } from '@/features/rooms/util/format-stat'
import { TsChange } from '@/features/ui/ui/ts-change'
import { TsPrice } from '@/features/ui/ui/ts-price'
import { TsText } from '@/features/ui/ui/ts-text'
import { TsTokenLogo } from '@/features/ui/ui/ts-token-logo'
import { TS } from '@/features/ui/util/ts-colors'

/** Diamond stands out in ice; the other tiers are quiet. */
function TierTag({ tier }: { tier: Tier }) {
  const diamond = tier === 'diamond'
  return (
    <View
      style={{
        backgroundColor: diamond ? TS.iceSoft : TS.fill,
        borderRadius: 10,
        height: 20,
        justifyContent: 'center',
        paddingHorizontal: 8,
      }}
    >
      <TsText
        className="font-inter-semibold"
        style={{ color: diamond ? '#0B5E8A' : TS.text2, fontSize: 11, lineHeight: 14 }}
      >
        {tier[0].toUpperCase() + tier.slice(1)}
      </TsText>
    </View>
  )
}

/**
 * One token of a card as a list row: the logo, the symbol with its tier, and a grey line with the numbers behind it
 * (days held, share of the bag, drawdown, dip buyer, never sold). At the right, the gain since entry as "PnL"; for a
 * token with no entry price, the market price with its 24 h change. Never an amount. The parent gives the side
 * padding and the hairlines.
 */
export function Holding({ h, quote }: { h: Partial<TokenMetrics>; quote?: TokenQuote }) {
  const facts = [
    h.holdDays != null ? `Held ${Math.round(h.holdDays)} ${Math.round(h.holdDays) === 1 ? 'day' : 'days'}` : null,
    h.portfolioPct != null ? `${Math.round(h.portfolioPct)}% of bag` : null,
    h.drawdown != null ? `${formatDrawdown(h.drawdown)} drawdown` : null,
    h.vsEntry === null ? 'Airdrop' : null,
    h.dipBuyer ? 'Dip buyer' : null,
    h.neverSold ? 'Never sold' : null,
  ].filter((f) => f !== null)
  const named = !!(h.symbol || h.token)
  if (!named && !h.tier && facts.length === 0) return null
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 68, paddingVertical: 10 }}>
      <TsTokenLogo size={40} uri={quote?.imageUrl} />
      <View style={{ flex: 1 }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 5 }}>
          {named ? (
            <TsText numberOfLines={1} style={{ flexShrink: 1, fontSize: 17, lineHeight: 22 }} variant="rowTitle">
              {h.symbol || 'Unknown token'}
            </TsText>
          ) : null}
          {h.tier ? <TierTag tier={h.tier} /> : null}
        </View>
        {facts.length > 0 ? (
          <TsText numberOfLines={2} style={{ marginTop: 2 }} variant="meta">
            {facts.join(' · ')}
          </TsText>
        ) : null}
      </View>
      {h.vsEntry != null ? (
        <View
          accessibilityLabel={`PnL ${formatSignedPct((h.vsEntry - 1) * 100, 1)}`}
          accessible
          style={{ alignItems: 'flex-end' }}
        >
          <TsChange pct={(h.vsEntry - 1) * 100} />
          <TsText variant="meta">PnL</TsText>
        </View>
      ) : quote?.priceUsd != null || quote?.change24hPct != null ? (
        <View style={{ alignItems: 'flex-end' }}>
          {quote.priceUsd != null ? <TsPrice usd={quote.priceUsd} /> : null}
          {quote.change24hPct != null ? <TsChange pct={quote.change24hPct} /> : null}
        </View>
      ) : null}
    </View>
  )
}
