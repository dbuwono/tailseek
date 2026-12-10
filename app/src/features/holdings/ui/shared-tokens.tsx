import { View } from 'react-native'

import { sharedTokenChips, sharedTokensLabel } from '@/features/rooms/util/shared-tokens'
import { TsText } from '@/features/ui/ui/ts-text'
import { TS } from '@/features/ui/util/ts-colors'

function Pill({ label }: { label: string }) {
  return (
    <View
      style={{
        backgroundColor: TS.surface,
        borderRadius: 14,
        height: 28,
        justifyContent: 'center',
        paddingHorizontal: 10,
      }}
    >
      <TsText className="font-inter-semibold" style={{ fontSize: 14, lineHeight: 20 }}>
        {label}
      </TsText>
    </View>
  )
}

/**
 * The icebreaker: the symbols of the tokens you both hold, 3 pills and `+N`, on a jade tint (it brings its own ground,
 * so it reads on any screen). Nothing shows with no symbol.
 */
export function SharedTokens({ symbols }: { symbols: readonly string[] }) {
  if (symbols.length === 0) return null
  const { more, shown } = sharedTokenChips(symbols)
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
        {shown.map((symbol, i) => (
          <Pill key={i} label={symbol} />
        ))}
        {more > 0 ? <Pill label={`+${more}`} /> : null}
      </View>
    </View>
  )
}
