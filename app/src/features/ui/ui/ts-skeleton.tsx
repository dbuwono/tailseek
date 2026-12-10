import { type ReactNode, useEffect } from 'react'
import { type DimensionValue, type StyleProp, View, type ViewProps, type ViewStyle } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'

import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

/**
 * What a screen or a list shows while its first load runs: grey blocks in the shape of the content, so nothing jumps
 * when the data comes. Everything inside breathes together, slowly; with Reduce Motion it stands still. A screen
 * reader hears the one `label` and none of the blocks. Build the shape from `TsBone`, `TsSkeletonHeading` and
 * `TsSkeletonRows`. Errors and empty lists stay with `TsState`.
 */
export function TsSkeleton({ label = 'Loading', style, ...props }: ViewProps & { label?: string }) {
  const reduce = useReducedMotion()
  const dim = useSharedValue(1)
  useEffect(() => {
    if (!reduce) dim.set(withRepeat(withTiming(0.5, { duration: 800 }), -1, true))
  }, [dim, reduce])
  const breathing = useAnimatedStyle(() => ({ opacity: dim.get() }))
  return (
    <Animated.View
      accessibilityLabel={label}
      accessibilityState={{ busy: true }}
      accessible
      style={[style, breathing]}
      {...props}
    />
  )
}

type TsBoneProps = {
  /** A block of this height. */
  height?: number
  /** A line of text with this line height: the bar is lower than the line and centred in it, as the letters are. */
  line?: number
  /** 6 dp for a bar; give a poster's or a card's own radius. A `size` without it is a circle. */
  radius?: number
  /** A square of this side: a circle for an avatar or a logo, or a poster with `radius`. */
  size?: number
  style?: StyleProp<ViewStyle>
  width?: DimensionValue
}

/** One grey block of a skeleton, hidden from screen readers. */
export function TsBone({ height, line, radius, size, style, width }: TsBoneProps) {
  const h = size ?? (line ? Math.round(line * 0.55) : height)
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={[
        {
          backgroundColor: TS.fill2,
          borderRadius: radius ?? (size ? size / 2 : 6),
          height: h,
          marginVertical: line && h ? (line - h) / 2 : undefined,
          width: size ?? width,
        },
        style,
      ]}
    />
  )
}

/** The place of a `TsSectionHeader`. */
export function TsSkeletonHeading({ width = 132 }: { width?: DimensionValue }) {
  return (
    <View style={{ paddingBottom: 8, paddingHorizontal: TS_GUTTER, paddingTop: 20 }}>
      <TsBone line={28} width={width} />
    </View>
  )
}

/** The widths of the two lines of a row, so the rows do not look stamped. */
const LINES = [
  ['46%', '68%'],
  ['58%', '44%'],
  ['38%', '60%'],
] as const

type TsSkeletonRowsProps = {
  count?: number
  /** No page gutter: the rows already sit in a padded container. */
  flush?: boolean
  /** The height of the real row. */
  height?: number
  /** The side of the leading avatar, logo or poster; none without it. */
  leading?: number
  /** A poster's radius; a circle without it. */
  leadingRadius?: number
  /** At the right of every row: a round button, a switch. */
  trailing?: ReactNode
}

/** The place of a list of `TsRow`-like rows: a leading shape, two lines, hairlines between. */
export function TsSkeletonRows({
  count = 6,
  flush,
  height = 72,
  leading,
  leadingRadius,
  trailing,
}: TsSkeletonRowsProps) {
  return Array.from({ length: count }, (_, i) => (
    <View
      key={i}
      style={{
        alignItems: 'center',
        borderBottomColor: TS.line,
        borderBottomWidth: i === count - 1 ? 0 : 1,
        flexDirection: 'row',
        gap: 12,
        height,
        marginHorizontal: flush ? 0 : TS_GUTTER,
      }}
    >
      {leading ? <TsBone radius={leadingRadius} size={leading} /> : null}
      <View style={{ flex: 1 }}>
        <TsBone line={22} width={LINES[i % LINES.length][0]} />
        <TsBone line={18} width={LINES[i % LINES.length][1]} />
      </View>
      {trailing}
    </View>
  ))
}
