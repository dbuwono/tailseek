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

/** Match the loaded layout to stop content from shifting when the data arrives. */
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
  height?: number
  line?: number
  radius?: number
  size?: number
  style?: StyleProp<ViewStyle>
  width?: DimensionValue
}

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

export function TsSkeletonHeading({ width = 132 }: { width?: DimensionValue }) {
  return (
    <View style={{ paddingBottom: 8, paddingHorizontal: TS_GUTTER, paddingTop: 20 }}>
      <TsBone line={28} width={width} />
    </View>
  )
}

const LINES = [
  ['46%', '68%'],
  ['58%', '44%'],
  ['38%', '60%'],
] as const

type TsSkeletonRowsProps = {
  count?: number
  /** No page gutter: the rows already sit in a padded container. */
  flush?: boolean
  height?: number
  leading?: number
  leadingRadius?: number
  trailing?: ReactNode
}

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
