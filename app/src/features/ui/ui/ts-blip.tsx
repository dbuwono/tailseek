import Svg, { Circle, Path } from 'react-native-svg'

import { TS } from '@/features/ui/util/ts-colors'

type TsBlipProps = {
  color?: string
  ring?: string
}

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
