import type { Tier, TokenMetrics, TokenQuote } from '@tailseek/sdk'
import { View } from 'react-native'

import { holdingFacts, pnlLabel, pnlPct } from '@/features/holdings/util/holding-facts'
import { useOpenToken } from '@/features/token/data-access/use-open-token'
import { TsChange } from '@/features/ui/ui/ts-change'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsPrice } from '@/features/ui/ui/ts-price'
import { TsText } from '@/features/ui/ui/ts-text'
import { TsTokenLogo } from '@/features/ui/ui/ts-token-logo'
import { TS } from '@/features/ui/util/ts-colors'

/** Diamond stands out in jade; the other tiers are quiet. */
function TierTag({ tier }: { tier: Tier }) {
  const diamond = tier === 'diamond'
  return (
    <View
      style={{
        backgroundColor: diamond ? TS.accentSoft : TS.fill,
        borderRadius: 10,
        height: 20,
        justifyContent: 'center',
        paddingHorizontal: 8,
      }}
    >
      <TsText
        className="font-inter-semibold"
        style={{ color: diamond ? TS.accentInk : TS.text2, fontSize: 11, lineHeight: 14 }}
      >
        {tier[0].toUpperCase() + tier.slice(1)}
      </TsText>
    </View>
  )
}

/**
 * One token of a card as a list row: the logo, the symbol with its tier, and a grey line with the numbers behind it
 * (days held, share of the bag, drawdown, dip buyer, never sold). At the right, the gain since entry as "PnL"; for a
 * token with no entry price, the market price with its 24 h change. Never an amount. A row with a mint is a
 * button that opens the token; `onOpen` runs just before, e.g. to close the sheet the row is in. The parent gives the side padding and the hairlines.
 */
export function Holding({ h, onOpen, quote }: { h: Partial<TokenMetrics>; onOpen?: () => void; quote?: TokenQuote }) {
  const facts = holdingFacts(h)
  const pnl = pnlPct(h.vsEntry)
  const named = !!(h.symbol || h.token)
  const openToken = useOpenToken()
  if (!named && !h.tier && facts.length === 0) return null
  const { token } = h
  return (
    <TsPressScale
      accessibilityHint={token ? 'Opens the token' : undefined}
      accessibilityRole={token ? 'button' : undefined}
      disabled={!token}
      onPress={() => {
        if (!token) return
        onOpen?.()
        openToken(token)
      }}
      scale={0.98}
      style={{ alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 68, paddingVertical: 10 }}
    >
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
      {pnl !== null ? (
        <View accessibilityLabel={pnlLabel(pnl)} accessible style={{ alignItems: 'flex-end' }}>
          <TsChange pct={pnl} />
          <TsText variant="meta">PnL</TsText>
        </View>
      ) : quote?.priceUsd != null || quote?.change24hPct != null ? (
        <View style={{ alignItems: 'flex-end' }}>
          {quote.priceUsd != null ? <TsPrice usd={quote.priceUsd} /> : null}
          {quote.change24hPct != null ? <TsChange pct={quote.change24hPct} /> : null}
        </View>
      ) : null}
    </TsPressScale>
  )
}
