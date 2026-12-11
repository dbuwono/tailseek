import { View } from 'react-native'

import { sharedTokenChips, sharedTokensLabel } from '@/features/rooms/util/shared-tokens'
import { TsText } from '@/features/ui/ui/ts-text'
import { TsTokenLogo } from '@/features/ui/ui/ts-token-logo'
import { TS } from '@/features/ui/util/ts-colors'

type Item = { imageUrl: string | null; symbol: string }

function Pill({ item, label }: { item?: Item; label?: string }) {
  return (
    <View
      style={{
        alignItems: 'center',
        backgroundColor: TS.surface,
        borderRadius: 16,
        flexDirection: 'row',
        gap: 6,
        height: 32,
        paddingLeft: item ? 4 : 12,
        paddingRight: 12,
      }}
    >
      {item ? <TsTokenLogo size={24} uri={item.imageUrl} /> : null}
      <TsText className="font-inter-semibold" style={{ fontSize: 14, lineHeight: 20 }}>
        {item ? item.symbol : label}
      </TsText>
    </View>
  )
}

/**
 * The icebreaker: the tokens you both hold, 3 pills with their logo and symbol, and `+N`, on a jade tint (it brings its
 * own ground, so it reads on any screen). Nothing shows with no token.
 */
export function SharedTokens({ tokens }: { tokens: readonly Item[] }) {
  if (tokens.length === 0) return null
  const symbols = tokens.map((t) => t.symbol)
  const { more } = sharedTokenChips(symbols)
  return (
    <View
      accessibilityLabel={sharedTokensLabel(symbols)}
      accessible
      style={{ backgroundColor: TS.accentSoft, borderRadius: 16, gap: 8, paddingHorizontal: 16, paddingVertical: 14 }}
    >
      <TsText style={{ color: TS.accentInk }} variant="label">
        You both hold
      </TsText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {tokens.slice(0, symbols.length - more).map((t, i) => (
          <Pill item={t} key={i} />
        ))}
        {more > 0 ? <Pill label={`+${more}`} /> : null}
      </View>
    </View>
  )
}
