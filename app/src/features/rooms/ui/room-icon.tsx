import Svg, { Circle, Path } from 'react-native-svg'

import { TS } from '@/features/ui/util/ts-colors'

const ICONS = {
  ghost: <Circle cx={12} cy={12} r={8.5} strokeDasharray="3 3.5" />,
  plus: <Path d="M12 5v14M5 12h14" />,
  wave: (
    <Path d="M18 11V6a2 2 0 0 0-4 0M14 10V4a2 2 0 0 0-4 0v2M10 10.5V6a2 2 0 0 0-4 0v8M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
  ),
} as const

type RoomIconProps = { color?: string; name: keyof typeof ICONS; size?: number }

/** Keep this icon decorative because its adjacent label already names the action. */
export function RoomIcon({ color = TS.text, name, size = 16 }: RoomIconProps) {
  return (
    <Svg
      fill="none"
      height={size}
      stroke={color}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.75}
      viewBox="0 0 24 24"
      width={size}
    >
      {ICONS[name]}
    </Svg>
  )
}
