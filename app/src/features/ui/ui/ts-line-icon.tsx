import Svg, { Path } from 'react-native-svg'

import { TS } from '@/features/ui/util/ts-colors'

export const TS_PATHS = {
  back: 'M15 5l-7 7 7 7',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6L6 18',
  chat: 'M20 11.5a8 8 0 0 1-11.7 7.1L4 20l1.3-4A8 8 0 1 1 20 11.5z',
  copy: 'M9 9h10v10H9zM5 15V5h10',
  enter: 'M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M4 12h11M11 8l4 4-4 4',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6z',
  locate: 'M20 4L4 10.5l7 2.5 2.5 7z',
  lock: 'M7 11h10a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2zM8 11V8a4 4 0 0 1 8 0v3',
  people:
    'M9 4.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7zM2.5 20c.9-3.4 3.4-5 6.5-5s5.6 1.6 6.5 5M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 15.5c1.5.7 2.5 2.2 3 4.5',
  plus: 'M12 5v14M5 12h14',
  pin: 'M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  refresh: 'M20 12a8 8 0 1 1-2.34-5.66L20 8.5M20 4v4.5h-4.5',
  search: 'M10.5 17.5a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4.55-4.55',
  send: 'M12 19V5M6 11l6-6 6 6',
  share: 'M12 15V4M8 8l4-4 4 4M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5',
  torch: 'M13 3L5 13.5h6L10 21l8-10.5h-6z',
} as const

export type TsPathName = keyof typeof TS_PATHS

type TsLineIconProps = { color?: string; name: TsPathName; size?: number; strokeWidth?: number }

/** Let the adjacent label announce the action so the icon does not repeat it. */
export function TsLineIcon({ color = TS.text, name, size = 22, strokeWidth = 1.75 }: TsLineIconProps) {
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
      <Path d={TS_PATHS[name]} />
    </Svg>
  )
}
