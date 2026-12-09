import { useEffect, useState } from 'react'
import { Pressable, View } from 'react-native'

import { useReduceMotion } from '@/features/pixel/data-access/use-reduce-motion'
import { PixelIcon } from '@/features/pixel/ui/pixel-art'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import type { PixelIconName } from '@/features/pixel/util/pixel-art'
import { PX } from '@/features/pixel/util/pixel-colors'

const VARIANTS = {
  danger: { bg: PX.coral, image: undefined, lit: PX.coralLight, shade: PX.coralDark, text: PX.coralInk },
  ghost: { bg: 'transparent', image: undefined, lit: undefined, shade: undefined, text: PX.gold },
  primary: {
    bg: PX.orange,
    image: `linear-gradient(90deg, ${PX.amber}, ${PX.orange} 45%, ${PX.magenta})`,
    lit: `${PX.white}55`,
    shade: `${PX.violet}66`,
    text: PX.ink,
  },
  secondary: { bg: PX.raised, image: undefined, lit: PX.edgeLight, shade: PX.sunk, text: PX.lilacLight },
  success: { bg: PX.green, image: undefined, lit: PX.greenLight, shade: PX.greenDark, text: PX.greenInk },
} as const

/** Every variant goes flat when disabled: no gradient, no glow, dim text, so it reads as off rather than broken. */
const DISABLED = { bg: PX.raised, image: undefined, lit: undefined, shade: undefined, text: PX.dim }

const SIZES = { lg: { font: 14, h: 52 }, md: { font: 13, h: 44 }, sm: { font: 11, h: 32 } } as const

export type PixelButtonVariant = keyof typeof VARIANTS

type PixelButtonProps = {
  accessibilityLabel?: string
  disabled?: boolean
  /** Grow to share a row equally with its siblings (two-button rows). */
  fill?: boolean
  icon?: PixelIconName
  /** Leave out for an icon-only square button; then pass accessibilityLabel. */
  label?: string
  loading?: boolean
  onPress?: () => void
  size?: keyof typeof SIZES
  variant?: PixelButtonVariant
}

/** Three stepping squares while a request runs; they stand still when Reduce Motion is on. */
function Dots({ color }: { color: string }) {
  const reduce = useReduceMotion()
  const [on, setOn] = useState(0)
  useEffect(() => {
    if (reduce) return
    const id = setInterval(() => setOn((n) => (n + 1) % 3), 300)
    return () => clearInterval(id)
  }, [reduce])
  return (
    <View className="flex-row gap-1.5">
      {[0, 1, 2].map((i) => (
        <View key={i} style={{ backgroundColor: color, height: 6, opacity: reduce || i === on ? 1 : 0.4, width: 6 }} />
      ))}
    </View>
  )
}

export function PixelButton({
  accessibilityLabel,
  disabled,
  fill,
  icon,
  label,
  loading,
  onPress,
  size = 'md',
  variant = 'primary',
}: PixelButtonProps) {
  const v = disabled ? DISABLED : VARIANTS[variant]
  const s = SIZES[size]
  const inert = disabled || loading
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityRole="button"
      accessibilityState={{ busy: loading, disabled }}
      disabled={inert}
      hitSlop={s.h < 44 ? (44 - s.h) / 2 : undefined}
      onPress={onPress}
      style={fill ? { flex: 1 } : undefined}
    >
      {({ pressed }) => (
        <View
          style={{
            alignItems: 'center',
            backgroundColor: v.bg,
            backgroundImage: v.image,
            borderColor: variant === 'ghost' && !disabled ? PX.edge : PX.ink,
            borderWidth: variant === 'ghost' && !disabled ? 2 : 3,
            boxShadow: [
              v.lit && `inset 0 ${pressed ? -3 : 3}px 0 0 ${v.lit}`,
              v.shade && `inset 0 ${pressed ? 3 : -3}px 0 0 ${v.shade}`,
              variant === 'primary' && !inert && `0 0 18px ${PX.magenta}66`,
            ]
              .filter(Boolean)
              .join(', '),
            flexDirection: 'row',
            gap: 8,
            height: s.h,
            justifyContent: 'center',
            paddingHorizontal: label ? 14 : 0,
            transform: [{ translateY: pressed ? 2 : 0 }],
            width: label ? undefined : s.h,
          }}
        >
          {loading ? (
            <Dots color={v.text} />
          ) : (
            <>
              {icon ? <PixelIcon color={v.text} name={icon} /> : null}
              {label ? (
                <PixelText style={{ color: v.text, fontSize: s.font }} variant="button">
                  {label}
                </PixelText>
              ) : null}
            </>
          )}
        </View>
      )}
    </Pressable>
  )
}
