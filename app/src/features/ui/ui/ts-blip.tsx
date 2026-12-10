import Svg, { Circle, Path } from 'react-native-svg'

import { TS } from '@/features/ui/util/ts-colors'

type TsBlipProps = {
  color?: string
  /** The ground it sits on: the blip is then an 8 dp dot with a 2 dp ring in this colour, to sit on the corner of an icon. */
  ring?: string
}

/**
 * The blip of the Seek mark, in jade: the one sign for live and active (a live room, the current tab). Alone it is
 * 14 dp, the dot with the faint open ring of the mark as its halo. It is decoration: the text next to it says "Live".
 */
export function TsBlip({ color = TS.accent, ring }: TsBlipProps) {
  if (ring)
    return (
      <Svg height={12} viewBox="0 0 12 12" width={12}>
        <Circle cx={6} cy={6} fill={ring} r={6} />
        <Circle cx={6} cy={6} fill={color} r={4} />
      </Svg>
    )
  return (
    <Svg height={14} viewBox="0 0 14 14" width={14}>
      <Path
        d="M7 1.5A5.5 5.5 0 1 0 12.5 7"
        fill="none"
        stroke={color}
        strokeLinecap="round"
        strokeOpacity={0.35}
        strokeWidth={1.5}
      />
      <Circle cx={10.9} cy={3.1} fill={color} r={2.6} />
    </Svg>
  )
}
