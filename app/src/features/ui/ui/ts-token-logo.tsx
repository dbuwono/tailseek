import { useState } from 'react'
import { Image, View } from 'react-native'

import { TsText } from '@/features/ui/ui/ts-text'
import { TS } from '@/features/ui/util/ts-colors'
import { tokenMonogram, tokenTint } from '@/features/ui/util/token-look'

type Props = {
  size?: number
  /** With it, a missing logo shows the ticker's letter on its tint instead of a neutral circle. */
  symbol?: string
  uri?: string | null
}

// The symbol next to a logo already names the token.
const DECORATIVE = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const

/** A token's round logo from its remote image; a monogram or a neutral circle when there is none or it does not load. */
export function TsTokenLogo({ size = 36, symbol, uri }: Props) {
  const [failed, setFailed] = useState<string | null>(null)
  const shape = { backgroundColor: TS.fill2, borderRadius: size / 2, height: size, width: size }
  if (uri && failed !== uri)
    return (
      <Image
        {...DECORATIVE}
        accessibilityIgnoresInvertColors
        onError={() => setFailed(uri)}
        source={{ uri }}
        style={shape}
      />
    )
  if (!symbol) return <View {...DECORATIVE} style={shape} />
  return (
    <View
      {...DECORATIVE}
      style={{ ...shape, alignItems: 'center', backgroundColor: tokenTint(symbol), justifyContent: 'center' }}
    >
      <TsText
        className="font-inter-semibold text-ts-surface"
        style={{ fontSize: Math.round(size * 0.55), lineHeight: size }}
      >
        {tokenMonogram(symbol)}
      </TsText>
    </View>
  )
}

/** A coin badge: the token logo in a white ring with a small shadow, docked on an orb, a chip or a map pin. */
export function TsTokenCoin({ size, symbol, uri }: { size: number; symbol: string; uri?: string | null }) {
  const ring = size < 16 ? 1.5 : 2
  return (
    <View
      style={{
        backgroundColor: TS.surface,
        borderRadius: size / 2,
        boxShadow: '0 1px 3px rgba(10,11,13,0.28)',
        padding: ring,
      }}
    >
      <TsTokenLogo size={size - ring * 2} symbol={symbol} uri={uri} />
    </View>
  )
}
