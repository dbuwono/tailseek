import Svg, { Path, Rect } from 'react-native-svg'

import { TS } from '@/features/ui/util/ts-colors'

/** The verified Seeker seal: a jade rosette (two rounded squares, one turned 45°) with a white check. */
export function TsSeal({ size = 14 }: { size?: number }) {
  const square = { fill: TS.accent, height: 17, rx: 4, width: 17, x: 3.5, y: 3.5 }
  return (
    <Svg accessibilityLabel="Verified Seeker" accessibilityRole="image" height={size} viewBox="0 0 24 24" width={size}>
      <Rect {...square} />
      <Rect {...square} transform="rotate(45 12 12)" />
      <Path
        d="M8 12.2l2.8 2.8L16 9.6"
        fill="none"
        stroke={TS.surface}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2.25}
      />
    </Svg>
  )
}
