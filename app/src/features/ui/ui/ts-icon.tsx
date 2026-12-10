import Svg, { Circle, Path, Rect } from 'react-native-svg'

import { TS } from '@/features/ui/util/ts-colors'

/** Line icons on a 24 unit grid. They take their stroke from the `Svg` around them. */
const ICONS = {
  back: <Path d="M15 5l-7 7 7 7" />,
  check: <Path d="M5 12.5l4.5 4.5L19 7.5" />,
  chevron: <Path d="M9 6l6 6-6 6" />,
  close: <Path d="M6 6l12 12M18 6L6 18" />,
  diamond: <Path d="M6.5 3.5h11L21.5 9 12 20.5 2.5 9zM2.5 9h19M9 9l3 11.5L15 9" />,
  dip: <Path d="M7 7l10 10M17 9v8H9" />,
  discover: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M15.5 8.5l-2 5-5 2 2-5z" />
    </>
  ),
  explore: (
    <>
      <Path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z" />
      <Circle cx={12} cy={10} r={2.5} />
    </>
  ),
  feed: <Path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />,
  handshake: (
    <Path d="M11 17l2 2a1 1 0 1 0 3-3M14 14l2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4M21 3l1 11h-2M3 3L2 14l6.5 6.5a1 1 0 1 0 3-3M3 4h8" />
  ),
  me: (
    <>
      <Circle cx={12} cy={8} r={4} />
      <Path d="M4 20c1.5-3.6 4.5-5 8-5s6.5 1.4 8 5" />
    </>
  ),
  scan: (
    <>
      <Path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" />
      <Rect height={6} rx={1} width={6} x={9} y={9} />
    </>
  ),
  star: <Path d="M12 3.5l2.6 5.3 5.9.9-4.25 4.1 1 5.8L12 16.9l-5.25 2.7 1-5.8L3.5 9.7l5.9-.9z" />,
} as const

export type TsIconName = keyof typeof ICONS

type TsIconProps = { color?: string; name: TsIconName; size?: number; strokeWidth?: number }

/** A clean line icon with a 1.75 stroke and round ends. It is decoration: the label next to it speaks. */
export function TsIcon({ color = TS.text, name, size = 22, strokeWidth = 1.75 }: TsIconProps) {
  return (
    <Svg
      fill="none"
      height={size}
      stroke={color}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={strokeWidth}
      viewBox="0 0 24 24"
      width={size}
    >
      {ICONS[name]}
    </Svg>
  )
}
