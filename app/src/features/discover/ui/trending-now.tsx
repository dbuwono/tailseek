import type { TrendingToken } from '@tailseek/sdk'
import { Image, View } from 'react-native'

import { useTrending } from '@/features/discover/data-access/use-trending'
import { eventsLabel } from '@/features/discover/util/top-token-label'
import { quoteLabel, quoteTone } from '@/features/holdings/util/quote'
import { CoingeckoAttribution } from '@/features/pixel/ui/coingecko-attribution'
import { PixelChip } from '@/features/pixel/ui/pixel-chip'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'

const LOGO = 16

function TokenRow({ t }: { t: TrendingToken }) {
  const price = quoteLabel(t)
  return (
    <View className="flex-row items-center gap-2">
      {t.imageUrl ? (
        <Image accessibilityIgnoresInvertColors source={{ uri: t.imageUrl }} style={{ height: LOGO, width: LOGO }} />
      ) : (
        <View style={{ backgroundColor: PX.raised, borderColor: PX.edge, borderWidth: 2, height: LOGO, width: LOGO }} />
      )}
      <PixelText numberOfLines={1} style={{ flexShrink: 1 }}>
        {t.symbol || 'Unknown token'}
      </PixelText>
      <PixelText numberOfLines={1} style={{ color: PX.dim, flex: 1 }} variant="small">
        {t.heldAtEvents > 0 ? `held at ${eventsLabel(t.heldAtEvents)}` : ''}
      </PixelText>
      {price ? <PixelChip label={price} tone={quoteTone(t.change24hPct)} /> : null}
    </View>
  )
}

/**
 * The trending Solana tokens, above TOP AT EVENTS on Explore. It shows nothing while it loads, on an error, or with no
 * tokens. The bottom margin is the list's own gap between rows.
 */
export function TrendingNow() {
  const tokens = useTrending().data?.tokens ?? []
  if (tokens.length === 0) return null
  return (
    <PixelPanel style={{ marginBottom: 8 }}>
      <View className="gap-3 px-3 py-2.5">
        <PixelText variant="label">TRENDING NOW</PixelText>
        {tokens.map((t) => (
          <TokenRow key={t.token} t={t} />
        ))}
        <CoingeckoAttribution />
      </View>
    </PixelPanel>
  )
}
