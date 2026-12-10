import type { TokenQuote } from '@tailseek/sdk'
import { View } from 'react-native'

import { useTopTokens } from '@/features/discover/data-access/use-top-tokens'
import { useTrending } from '@/features/discover/data-access/use-trending'
import { eventsLabel, topTokenLabel } from '@/features/discover/util/top-token-label'
import { TsChange } from '@/features/ui/ui/ts-change'
import { TsCoingeckoAttribution } from '@/features/ui/ui/ts-coingecko-attribution'
import { TsPrice } from '@/features/ui/ui/ts-price'
import { TsRow } from '@/features/ui/ui/ts-row'
import { TsSectionHeader } from '@/features/ui/ui/ts-section-header'
import { TsText } from '@/features/ui/ui/ts-text'
import { TsTokenLogo } from '@/features/ui/ui/ts-token-logo'
import { TS_GUTTER } from '@/features/ui/util/ts-colors'

const MAX_TOP = 5

type TokenRowProps = {
  events: number
  last: boolean
  line: string | null
  quote: TokenQuote | null
  /** The place in a ranked list, shown left of the logo. */
  rank?: number
  symbol: string
}

/** One token: the logo, the symbol over a grey line, and the price over the 24 h change at the right. Read as one line by screen readers. */
function TokenRow({ events, last, line, quote, rank, symbol }: TokenRowProps) {
  const { change24hPct = null, imageUrl, priceUsd = null } = quote ?? {}
  return (
    <View accessibilityLabel={topTokenLabel({ events, quote, symbol })} accessible>
      <TsRow
        last={last}
        leading={
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
            {rank ? (
              <TsText className="font-inter-medium text-center text-ts-text-2" style={{ minWidth: 14 }}>
                {rank}
              </TsText>
            ) : null}
            <TsTokenLogo uri={imageUrl} />
          </View>
        }
        subtitle={line}
        title={symbol || 'Unknown token'}
        trailing={
          priceUsd != null || change24hPct != null ? (
            <View style={{ alignItems: 'flex-end' }}>
              {priceUsd != null ? <TsPrice usd={priceUsd} /> : null}
              {change24hPct != null ? <TsChange pct={change24hPct} /> : null}
            </View>
          ) : null
        }
      />
    </View>
  )
}

/**
 * The token lists under the rooms on Explore: CoinGecko's trending Solana tokens, then the tokens held at the most
 * events, ranked, with a note when demo rooms count. A list shows nothing while it loads, on an error, or with no tokens, so it never holds the rooms
 * back. "Data by CoinGecko" shows once, under whatever is listed.
 */
export function ExploreTokens() {
  const trending = useTrending().data?.tokens ?? []
  const topTokens = useTopTokens().data
  const top = topTokens?.tokens.slice(0, MAX_TOP) ?? []
  if (trending.length + top.length === 0) return null
  return (
    <View>
      {trending.length > 0 ? <TsSectionHeader title="Trending now" /> : null}
      {trending.map((t, i) => (
        <TokenRow
          events={t.heldAtEvents}
          key={t.token}
          last={i === trending.length - 1}
          line={t.heldAtEvents > 0 ? `Held at ${eventsLabel(t.heldAtEvents)}` : null}
          quote={t}
          symbol={t.symbol}
        />
      ))}
      {top.length > 0 ? <TsSectionHeader title="Top at events" /> : null}
      {top.length > 0 && topTokens?.demo ? (
        <TsText style={{ paddingBottom: 8, paddingHorizontal: TS_GUTTER }} variant="meta">
          Includes demo data
        </TsText>
      ) : null}
      {top.map((t, i) => (
        <TokenRow
          events={t.events}
          key={t.token}
          last={i === top.length - 1}
          line={eventsLabel(t.events)}
          quote={t.quote}
          rank={i + 1}
          symbol={t.symbol}
        />
      ))}
      <TsCoingeckoAttribution />
    </View>
  )
}
