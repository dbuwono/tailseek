import { Text, View } from 'react-native'
import Svg, { Circle, Path } from 'react-native-svg'

import { TS } from '@/features/ui/util/ts-colors'

type TsMarkProps = {
  /** The two arcs. */
  color?: string
  /** The dot the arcs seek; jade unless the mark is drawn in one colour. */
  dot?: string
  size?: number
}

/** The Seek mark: two open arcs closing in on a dot, on a 32 unit grid. Decoration; the name next to it speaks. */
export function TsMark({ color = TS.text, dot = TS.accent, size = 32 }: TsMarkProps) {
  return (
    <Svg height={size} viewBox="0 0 32 32" width={size}>
      <Path
        d="M16 3.75A12.25 12.25 0 1 0 28.25 16M16 21.75A5.75 5.75 0 1 0 10.25 16"
        fill="none"
        stroke={color}
        strokeLinecap="round"
        strokeWidth={3.5}
      />
      <Circle cx={24.66} cy={7.34} fill={dot} r={2.5} />
    </Svg>
  )
}

/**
 * The logo lockup: the mark, then "tailseek" in Plus Jakarta Sans ExtraBold with tight tracking. `size` is the height of the mark; the
 * wordmark follows it and ignores the phone's font size, as a logo should.
 */
export function TsLockup({ color = TS.text, dot, size = 32 }: TsMarkProps) {
  const fontSize = size * 0.85
  return (
    <View
      accessibilityLabel="Tailseek"
      accessibilityRole="image"
      accessible
      style={{ alignItems: 'center', flexDirection: 'row', gap: size * 0.2 }}
    >
      <TsMark color={color} dot={dot} size={size} />
      <Text
        allowFontScaling={false}
        style={{
          color,
          fontFamily: 'PlusJakartaSans-ExtraBold',
          fontSize,
          includeFontPadding: false,
          letterSpacing: -0.035 * fontSize,
          lineHeight: size,
        }}
      >
        tailseek
      </Text>
    </View>
  )
}
