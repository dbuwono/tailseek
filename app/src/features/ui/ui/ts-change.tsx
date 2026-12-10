import { View } from 'react-native'
import Svg, { Path } from 'react-native-svg'

import { formatChange, quoteTone } from '@/features/holdings/util/quote'
import { TsText } from '@/features/ui/ui/ts-text'
import { TS } from '@/features/ui/util/ts-colors'

const TONE = {
  coral: { color: TS.down, d: 'M0 1h8L4 7z' },
  green: { color: TS.up, d: 'M0 7h8L4 1z' },
  plain: { color: TS.text2, d: null },
} as const

/** A 24 h change: a small triangle up or down and the percent, green or red; flat is grey with no triangle. */
export function TsChange({ pct }: { pct: number }) {
  const { color, d } = TONE[quoteTone(pct)]
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', gap: 3, justifyContent: 'flex-end' }}>
      {d ? (
        <Svg height={8} viewBox="0 0 8 8" width={8}>
          <Path d={d} fill={color} />
        </Svg>
      ) : null}
      <TsText className="font-inter-medium" style={{ color }} variant="meta">
        {formatChange(pct).replace(/^[+-]/, '')}
      </TsText>
    </View>
  )
}
