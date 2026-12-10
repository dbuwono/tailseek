import type { TokenQuote } from '@tailseek/sdk'
import { useState } from 'react'
import { View } from 'react-native'

import { useTopTokens } from '@/features/discover/data-access/use-top-tokens'
import { useTrending } from '@/features/discover/data-access/use-trending'
import { eventsLabel, topTokenLabel } from '@/features/discover/util/top-token-label'
import { TsChange } from '@/features/ui/ui/ts-change'
import { TsCoingeckoAttribution } from '@/features/ui/ui/ts-coingecko-attribution'
import { TsPrice } from '@/features/ui/ui/ts-price'
import { TsRow } from '@/features/ui/ui/ts-row'
import { TsSectionHeader } from '@/features/ui/ui/ts-section-header'
import { TsTokenLogo } from '@/features/ui/ui/ts-token-logo'
import { tapSelection } from '@/features/ui/util/haptics'

const MAX_TRENDING = 5

type TokenRowProps = {
  events: number
  last: boolean
  line: string | null
  quote: TokenQuote | null
  symbol: string
}

/** One token: the logo, the symbol over a grey line, and the price over the 24 h change at the right. Read as one line by screen readers. */
function TokenRow({ events, last, line, quote, symbol }: TokenRowProps) {
  const { change24hPct = null, imageUrl, priceUsd = null } = quote ?? {}
  return (
    <View accessibilityLabel={topTokenLabel({ events, quote, symbol })} accessible>
      <TsRow
        last={last}
        leading={<TsTokenLogo uri={imageUrl} />}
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
 * Under the rooms on Explore: CoinGecko's trending Solana tokens, 5 of them until "See all" opens the rest, then "Data by CoinGecko" once, for these prices and
 * for the ones in the "Top at events" hero above the rooms. The list shows nothing while it loads, on an error, or with
 * no tokens, so it never holds the rooms back.
 */
export function ExploreTokens() {
  const [all, setAll] = useState(false)
  const tokens = useTrending().data?.tokens ?? []
  const trending = all ? tokens : tokens.slice(0, MAX_TRENDING)
  const more = tokens.length > trending.length
  const quoted = useTopTokens().data?.tokens.some((t) => t.quote) ?? false
  if (trending.length === 0 && !quoted) return null
  return (
    <View>
      {trending.length > 0 ? <TsSectionHeader title="Trending now" /> : null}
      {trending.map((t, i) => (
        <TokenRow
          events={t.heldAtEvents}
          key={t.token}
          last={i === trending.length - 1 && !more}
          line={t.heldAtEvents > 0 ? `Held at ${eventsLabel(t.heldAtEvents)}` : null}
          quote={t}
          symbol={t.symbol}
        />
      ))}
      {more ? (
        <TsRow
          chevron
          last
          onPress={() => {
            tapSelection()
            setAll(true)
          }}
          title="See all"
        />
      ) : null}
      <TsCoingeckoAttribution />
    </View>
  )
}
