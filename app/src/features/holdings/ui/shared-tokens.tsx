import { View } from 'react-native'

import { PixelChip } from '@/features/pixel/ui/pixel-chip'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { sharedTokenChips, sharedTokensLabel } from '@/features/rooms/util/shared-tokens'

/** The icebreaker row: the symbols of the tokens you both hold, 3 chips and `+N`. Nothing shows with no symbol. */
export function SharedTokens({ symbols }: { symbols: readonly string[] }) {
  if (symbols.length === 0) return null
  const { more, shown } = sharedTokenChips(symbols)
  return (
    <View accessibilityLabel={sharedTokensLabel(symbols)} accessible className="gap-2">
      <PixelText variant="label">YOU BOTH HOLD</PixelText>
      <View className="flex-row flex-wrap gap-2">
        {shown.map((symbol, i) => (
          <PixelChip key={i} label={symbol} tone="green" />
        ))}
        {more > 0 ? <PixelChip label={`+${more}`} /> : null}
      </View>
    </View>
  )
}
