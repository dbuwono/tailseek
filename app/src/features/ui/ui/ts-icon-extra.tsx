import Svg, { Circle, Path, Rect } from 'react-native-svg'

import { TS } from '@/features/ui/util/ts-colors'

/** Line icons on a 24 unit grid that `TsIcon` does not have yet. Same stroke rules; merge them into `TsIcon` later. */
const ICONS = {
  calendar: (
    <>
      <Rect height={15} rx={2} width={16} x={4} y={5} />
      <Path d="M4 10h16M8 3v4M16 3v4" />
    </>
  ),
  coin: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M12 7v10M15 9.5c-.6-1-1.7-1.5-3-1.5-1.7 0-3 .8-3 2s1.3 1.8 3 2 3 .8 3 2-1.3 2-3 2c-1.3 0-2.4-.5-3-1.5" />
    </>
  ),
  doc: <Path d="M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5" />,
  eye: (
    <>
      <Path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z" />
      <Circle cx={12} cy={12} r={3} />
    </>
  ),
  gear: (
    <>
      <Path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <Circle cx={12} cy={12} r={3} />
    </>
  ),
  share: <Path d="M12 15V4M8 8l4-4 4 4M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" />,
  shield: <Path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6z" />,
  signOut: <Path d="M10 4H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4M15 8l4 4-4 4M19 12H10" />,
  trash: <Path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />,
} as const

export type TsIconExtraName = keyof typeof ICONS

type TsIconExtraProps = { color?: string; name: TsIconExtraName; size?: number; strokeWidth?: number }

/** A line icon like `TsIcon`, from the second set. It is decoration: the label next to it speaks. */
export function TsIconExtra({ color = TS.text, name, size = 22, strokeWidth = 1.75 }: TsIconExtraProps) {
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
