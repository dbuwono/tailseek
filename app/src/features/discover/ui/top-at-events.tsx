import type { TopToken } from '@tailseek/sdk'
import { Image, View } from 'react-native'

import { useTopTokens } from '@/features/discover/data-access/use-top-tokens'
import { eventsLabel, topTokenLabel } from '@/features/discover/util/top-token-label'
import { quoteLabel, quoteTone } from '@/features/holdings/util/quote'
import { CoingeckoAttribution } from '@/features/pixel/ui/coingecko-attribution'
import { PixelChip } from '@/features/pixel/ui/pixel-chip'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'

const LOGO = 20
const MAX_ROWS = 5

function TokenRow({ t }: { t: TopToken }) {
  const price = t.quote ? quoteLabel(t.quote) : null
  return (
    <View accessibilityLabel={topTokenLabel(t)} accessible className="flex-row items-center gap-2">
      {t.quote?.imageUrl ? (
        <Image
          accessibilityIgnoresInvertColors
          source={{ uri: t.quote.imageUrl }}
          style={{ height: LOGO, width: LOGO }}
        />
      ) : (
        <View style={{ backgroundColor: PX.raised, borderColor: PX.edge, borderWidth: 2, height: LOGO, width: LOGO }} />
      )}
      <PixelText numberOfLines={1} style={{ flexShrink: 1 }}>
        {t.symbol || 'Unknown token'}
      </PixelText>
      <PixelText numberOfLines={1} style={{ color: PX.dim, flex: 1 }} variant="small">
        {eventsLabel(t.events)}
      </PixelText>
      {t.quote && price ? <PixelChip label={price} tone={quoteTone(t.quote.change24hPct)} /> : null}
    </View>
  )
}

/**
 * The tokens held at the most events, above the rooms on Explore. It shows nothing while it loads, on an error, or
 * with no tokens, so it never holds the rooms back. The bottom margin is the list's own gap between rows.
 */
export function TopAtEvents() {
  const tokens = useTopTokens().data?.tokens.slice(0, MAX_ROWS) ?? []
  if (tokens.length === 0) return null
  return (
    <PixelPanel style={{ marginBottom: 8 }}>
      <View className="gap-3 px-3 py-2.5">
        <PixelText variant="label">TOP AT EVENTS</PixelText>
        {tokens.map((t) => (
          <TokenRow key={t.token} t={t} />
        ))}
        <CoingeckoAttribution />
      </View>
    </PixelPanel>
  )
}
