import { type ReactNode, useState } from 'react'
import { Image, type TextProps, View } from 'react-native'

import { PixelLogo, PixelWordmark } from '@/features/pixel/ui/pixel-art'
import { PixelText, type PixelTextVariant } from '@/features/pixel/ui/pixel-text'
import { NIGHT_GLOW, PX } from '@/features/pixel/util/pixel-colors'

/** The layout box of a share image, in dp. It is 4:5, so the capture scales to 1080×1350 on any phone. */
export const SHARE_W = 320
export const SHARE_H = 400

const STARS = [
  [36, 60],
  [92, 28],
  [148, 76],
  [236, 44],
  [288, 96],
  [28, 196],
  [296, 232],
  [52, 328],
  [264, 348],
] as const

/** Text of a share image: it ignores the phone's font size, so nothing clips in the fixed box. */
export function ShareText(props: TextProps & { variant?: PixelTextVariant }) {
  return <PixelText allowFontScaling={false} {...props} />
}

const CHIP = { coral: PX.coral, gold: PX.sun, green: PX.green, plain: PX.gold } as const

export function ShareChip({ label, tone = 'plain' }: { label: string; tone?: keyof typeof CHIP }) {
  return (
    <View
      style={{
        backgroundColor: PX.raised,
        borderColor: PX.ink,
        borderWidth: 2,
        height: 20,
        justifyContent: 'center',
        paddingHorizontal: 6,
      }}
    >
      <ShareText style={{ color: CHIP[tone], fontSize: 10, lineHeight: 12 }} variant="button">
        {label}
      </ShareText>
    </View>
  )
}

/** A 20 dp token logo. `onSettled` fires once it has loaded or failed; with no URL or a failure, a pixel square. */
export function ShareLogo({ onSettled, uri }: { onSettled: () => void; uri?: string | null }) {
  const [failed, setFailed] = useState(false)
  if (!uri || failed) {
    return (
      <View style={{ backgroundColor: PX.raised, borderColor: PX.edgeLight, borderWidth: 2, height: 20, width: 20 }} />
    )
  }
  return (
    <Image
      accessibilityIgnoresInvertColors
      onError={() => {
        setFailed(true)
        onSettled()
      }}
      onLoad={onSettled}
      source={{ uri }}
      style={{ height: 20, width: 20 }}
    />
  )
}

/** One token row of a share image: logo, symbol and a chip. 24 dp high. */
export function ShareTokenRow({ chip, logo, symbol }: { chip?: ReactNode; logo: ReactNode; symbol: string }) {
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8, height: 24 }}>
      {logo}
      <ShareText numberOfLines={1} style={{ flex: 1 }}>
        {symbol}
      </ShareText>
      {chip}
    </View>
  )
}

/** The one big number of a share image with its label above it. 64 dp high. */
export function ShareBigNumber({ color = PX.amber, label, value }: { color?: string; label: string; value: string }) {
  return (
    <View>
      <ShareText style={{ lineHeight: 12 }} variant="label">
        {label}
      </ShareText>
      <ShareText
        adjustsFontSizeToFit
        numberOfLines={1}
        style={{ color, fontSize: 52, lineHeight: 52 }}
        variant="number"
      >
        {value}
      </ShareText>
    </View>
  )
}

/**
 * The frame of every share image: the night sky with a few pixel stars, an amber pixel border, the Tailseek mark on top
 * and the CoinGecko line at the bottom. A fixed 320×400 box; the children fill the 280×296 between the bars.
 */
export function ShareFrame({ children }: { children: ReactNode }) {
  return (
    <View
      style={{
        backgroundColor: PX.night,
        backgroundImage: NIGHT_GLOW,
        borderColor: PX.amber,
        borderWidth: 4,
        height: SHARE_H,
        overflow: 'hidden',
        padding: 16,
        width: SHARE_W,
      }}
    >
      {STARS.map(([left, top], i) => (
        <View
          key={i}
          style={{
            backgroundColor: PX.lilacLight,
            height: 2,
            left,
            opacity: i % 2 ? 0.4 : 0.7,
            position: 'absolute',
            top,
            width: 2,
          }}
        />
      ))}
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8, height: 24 }}>
        <PixelLogo size={24} />
        <PixelWordmark scale={2} />
      </View>
      <View style={{ flex: 1, justifyContent: 'space-between', paddingVertical: 12 }}>{children}</View>
      <ShareText style={{ color: PX.dim, fontSize: 11, lineHeight: 16 }} variant="small">
        Data by CoinGecko · tailseek
      </ShareText>
    </View>
  )
}
