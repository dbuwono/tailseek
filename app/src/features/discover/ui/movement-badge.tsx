import type { IndexToken } from '@tailseek/sdk'
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated'
import Svg, { Path } from 'react-native-svg'

import { movementLabel, movementSpoken } from '@/features/discover/util/irl-index'
import { TsText } from '@/features/ui/ui/ts-text'
import { TS } from '@/features/ui/util/ts-colors'

const LOOK = {
  down: { color: TS.down, d: 'M0 1h8L4 7z' },
  new: { color: TS.accent, d: null },
  same: { color: TS.text3, d: null },
  up: { color: TS.up, d: 'M0 7h8L4 1z' },
} as const

/**
 * How a token moved in the IRL Index since last week: a green arrow up or a red one down with the places, "NEW" in a
 * jade outline, or a grey dash. It slides in when it first shows, `delay` ms late so a list of them comes in as a
 * wave; with Reduce Motion it is just there.
 */
export function MovementBadge({ delay = 0, token }: { delay?: number; token: Pick<IndexToken, 'delta' | 'movement'> }) {
  const { color, d } = LOOK[token.movement]
  const fresh = token.movement === 'new'
  return (
    <Animated.View
      accessibilityLabel={movementSpoken(token)}
      accessible
      entering={FadeInDown.delay(delay).duration(240).reduceMotion(ReduceMotion.System)}
      style={{
        alignItems: 'center',
        borderColor: color,
        borderRadius: 7,
        borderWidth: fresh ? 1 : 0,
        flexDirection: 'row',
        gap: 2,
        height: 14,
        justifyContent: 'center',
        paddingHorizontal: fresh ? 3 : 0,
      }}
    >
      {d ? (
        <Svg height={7} viewBox="0 0 8 8" width={7}>
          <Path d={d} fill={color} />
        </Svg>
      ) : null}
      <TsText
        className="font-inter-semibold"
        style={{ color, fontSize: fresh ? 8 : 10, letterSpacing: fresh ? 0.3 : 0, lineHeight: 12 }}
      >
        {movementLabel(token)}
      </TsText>
    </Animated.View>
  )
}
