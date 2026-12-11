import type { Preset } from '@tailseek/sdk'
import { useEffect, useRef } from 'react'
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated'
import Svg, { Circle, Path, Rect } from 'react-native-svg'

import { TS } from '@/features/ui/util/ts-colors'

/** On the 24 unit grid of `TsIcon`: a ghost, two circles that overlap, a name tag. */
const GLYPHS: Record<Preset, React.ReactNode> = {
  ghost: (
    <>
      <Path d="M5 20.5V11a7 7 0 0 1 14 0v9.5l-2.33-2-2.34 2-2.33-2-2.33 2-2.34-2z" />
      <Path d="M9.5 10.5V12M14.5 10.5V12" />
    </>
  ),
  open: (
    <>
      <Rect height={14} rx={3} width={18} x={3} y={5} />
      <Circle cx={8.5} cy={12} r={2.25} />
      <Path d="M14 10h4M14 14h2.5" />
    </>
  ),
  social: (
    <>
      <Circle cx={8.5} cy={12} r={5.5} />
      <Circle cx={15.5} cy={12} r={5.5} />
    </>
  ),
}

/** The tile gets louder as the preset shows more of you: grey, soft jade, solid jade. */
const TILES: Record<Preset, { bg: string; ink: string }> = {
  ghost: { bg: TS.fill, ink: TS.text2 },
  open: { bg: TS.accent, ink: TS.surface },
  social: { bg: TS.accentSoft, ink: TS.accent },
}

const POP = { damping: 11, stiffness: 240 } as const

type PresetIconProps = {
  color?: string
  /** Say it only where the icon stands alone; next to its label the icon is decoration. */
  label?: string
  /** The row behind is jade tinted, so the soft jade tile turns white to stay visible. */
  onTint?: boolean
  preset: Preset
  /** When this turns true the icon plays once: Ghost fades and floats in, the others pop. */
  selected?: boolean
  size?: number
  /** Side of a rounded tinted tile behind the glyph, for picker rows. */
  tile?: number
}

/** The glyph of a privacy preset, with the stroke of `TsIcon`. It stands still when Reduce Motion is on. */
export function PresetIcon({ color, label, onTint, preset, selected, size = 22, tile }: PresetIconProps) {
  const reduce = useReducedMotion()
  const shown = useSharedValue(1)
  const was = useRef(selected)
  useEffect(() => {
    if (selected && !was.current && !reduce) {
      shown.set(0)
      shown.set(withSpring(1, POP))
    }
    was.current = selected
  }, [reduce, selected, shown])
  const ghost = preset === 'ghost'
  const animated = useAnimatedStyle(() => {
    const t = shown.get()
    return ghost
      ? { opacity: 0.3 + 0.7 * t, transform: [{ translateY: (1 - t) * -5 }] }
      : { transform: [{ scale: 0.75 + 0.25 * t }] }
  })
  const look = TILES[preset]
  return (
    <Animated.View
      accessibilityElementsHidden={!label}
      accessibilityLabel={label}
      accessibilityRole={label ? 'image' : undefined}
      accessible={!!label}
      importantForAccessibility={label ? 'yes' : 'no-hide-descendants'}
      style={[
        tile
          ? {
              alignItems: 'center',
              backgroundColor: onTint && preset === 'social' ? TS.surface : look.bg,
              borderRadius: tile * 0.3,
              height: tile,
              justifyContent: 'center',
              width: tile,
            }
          : undefined,
        animated,
      ]}
    >
      <Svg
        fill="none"
        height={size}
        stroke={color ?? (tile ? look.ink : TS.text2)}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={1.75}
        viewBox="0 0 24 24"
        width={size}
      >
        {GLYPHS[preset]}
      </Svg>
    </Animated.View>
  )
}
