import { type ReactNode, useState } from 'react'
import { Image, Text, type TextProps, View } from 'react-native'
import Svg, { Circle, Path } from 'react-native-svg'

import { ShareMark } from '@/features/card/ui/share-mark'
import { TsTokenLogo } from '@/features/ui/ui/ts-token-logo'
import { CoingeckoLockup } from '@/features/ui/ui/ts-coingecko-attribution'

/** Keep the share layout at 4:5 so every device can capture it at the same aspect ratio. */
export const SHARE_W = 432
export const SHARE_H = 540

export const SHARE = {
  accent: '#5FE0C2',
  bg: '#0A0F0D',
  down: '#FF5A4A',
  fill: '#151C19',
  line: 'rgba(255,255,255,0.08)',
  text: '#FFFFFF',
  text2: '#9AA8A2',
  text3: '#6B727D',
  up: '#2FD66B',
} as const

const FONT = {
  bold: 'Inter-Bold',
  display: 'PlusJakartaSans-ExtraBold',
  medium: 'Inter-Medium',
  regular: 'Inter-Regular',
  semibold: 'Inter-SemiBold',
}

/** Ignore dynamic type in the share image so text fits the fixed capture box. */
export function ShareText({ style, weight = 'regular', ...props }: TextProps & { weight?: keyof typeof FONT }) {
  return (
    <Text
      allowFontScaling={false}
      style={[
        { color: SHARE.text, fontFamily: FONT[weight], fontVariant: ['tabular-nums'], includeFontPadding: false },
        style,
      ]}
      {...props}
    />
  )
}

export function ShareLabel({ children }: { children: string }) {
  return (
    <ShareText
      style={{ color: SHARE.text2, fontSize: 12, letterSpacing: 0.96, lineHeight: 16, textTransform: 'uppercase' }}
      weight="semibold"
    >
      {children}
    </ShareText>
  )
}

export function ShareTriangle({ size, tone }: { size: number; tone: 'down' | 'up' }) {
  return (
    <Svg height={size} viewBox="0 0 8 8" width={size}>
      <Path d={tone === 'up' ? 'M0 7h8L4 1z' : 'M0 1h8L4 7z'} fill={SHARE[tone]} />
    </Svg>
  )
}

type ShareLogoProps = { onSettled: () => void; symbol: string; uri?: string | null }

export function ShareLogo({ onSettled, symbol, uri }: ShareLogoProps) {
  const [failed, setFailed] = useState(false)
  const shape = { backgroundColor: SHARE.fill, borderRadius: 16, height: 32, width: 32 }
  if (!uri || failed) return <TsTokenLogo size={32} symbol={symbol} />
  return (
    <Image
      accessibilityIgnoresInvertColors
      onError={() => {
        setFailed(true)
        onSettled()
      }}
      onLoad={onSettled}
      source={{ uri }}
      style={shape}
    />
  )
}

export function ShareTokenRow({
  height,
  logo,
  right,
  symbol,
}: {
  height: number
  logo: ReactNode
  right?: ReactNode
  symbol: string
}) {
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12, height }}>
      {logo}
      <ShareText numberOfLines={1} style={{ flex: 1, fontSize: 17, lineHeight: 22 }} weight="semibold">
        {symbol}
      </ShareText>
      {right}
    </View>
  )
}

export function ShareBigNumber({ label, tone, value }: { label: string; tone?: 'down' | 'up'; value: string }) {
  return (
    <View style={{ flexShrink: 1 }}>
      <ShareLabel>{label}</ShareLabel>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
        {tone ? <ShareTriangle size={36} tone={tone} /> : null}
        <ShareText
          adjustsFontSizeToFit
          numberOfLines={1}
          style={{
            color: tone ? SHARE[tone] : SHARE.text,
            flexShrink: 1,
            fontSize: 88,
            letterSpacing: -3.08,
            lineHeight: 88,
          }}
          weight="display"
        >
          {tone ? value.replace(/^[+−]/, '') : value}
        </ShareText>
      </View>
    </View>
  )
}

export function ShareFrame({ children, label }: { children: ReactNode; label: string }) {
  return (
    <View style={{ backgroundColor: SHARE.bg, height: SHARE_H, overflow: 'hidden', padding: 28, width: SHARE_W }}>
      <Svg height={SHARE_H} style={{ left: 0, position: 'absolute', top: 0 }} width={SHARE_W}>
        {[110, 180, 250].map((r) => (
          <Circle
            cx={SHARE_W}
            cy={0}
            fill="none"
            key={r}
            r={r}
            stroke={SHARE.accent}
            strokeOpacity={0.14}
            strokeWidth={1.5}
          />
        ))}
      </Svg>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8, height: 28 }}>
        <ShareMark size={28} />
        <ShareText style={{ flex: 1, fontSize: 24, letterSpacing: -0.84, lineHeight: 28 }} weight="display">
          tailseek
        </ShareText>
        <ShareText style={{ color: SHARE.text2, fontSize: 14, lineHeight: 20 }} weight="medium">
          {label}
        </ShareText>
      </View>
      <View style={{ flex: 1 }}>{children}</View>
      <View style={{ alignItems: 'center', flexDirection: 'row', height: 18, justifyContent: 'space-between' }}>
        <ShareText style={{ color: SHARE.text2, fontSize: 13, lineHeight: 18 }}>
          Spot your people at any event.
        </ShareText>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
          <ShareText style={{ color: SHARE.text3, fontSize: 12, lineHeight: 18 }}>Data by</ShareText>
          <CoingeckoLockup height={14} onDark />
        </View>
      </View>
    </View>
  )
}
