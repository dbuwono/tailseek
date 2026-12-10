import { useState } from 'react'
import { Pressable, View } from 'react-native'
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import { TsText } from '@/features/ui/ui/ts-text'
import { tapSelection } from '@/features/ui/util/haptics'
import { TS_GUTTER } from '@/features/ui/util/ts-colors'

const LINES = 3
const DURATION = 240

type Size = { collapsed: number; full: number }

/**
 * A room's description, 3 lines at most. Longer text gets "More", which opens it in place: the height animates (or
 * jumps with Reduce Motion), and the ellipsis comes back only after it has closed. An unseen copy of the whole text is
 * measured, so the font size the person chose counts.
 */
export function RoomAbout({ text }: { text: string }) {
  const reduce = useReducedMotion()
  const [size, setSize] = useState<Size | null>(null)
  const [open, setOpen] = useState(false)
  const [clamped, setClamped] = useState(true)
  const height = useSharedValue(0)
  const animated = useAnimatedStyle(() => ({ height: height.get() }))
  const more = size !== null && size.full > size.collapsed + 1

  const toggle = () => {
    if (!size) return
    tapSelection()
    const next = !open
    setOpen(next)
    if (next) setClamped(false)
    const to = next ? size.full : size.collapsed
    if (reduce) {
      height.set(to)
      if (!next) setClamped(true)
      return
    }
    height.set(
      withTiming(to, { duration: DURATION }, (done) => {
        'worklet'
        if (done && !next) scheduleOnRN(setClamped, true)
      }),
    )
  }

  return (
    <View style={{ gap: 4, paddingHorizontal: TS_GUTTER }}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
        style={{ left: TS_GUTTER, opacity: 0, position: 'absolute', right: TS_GUTTER }}
      >
        <TsText
          className="text-ts-text-2"
          onTextLayout={({ nativeEvent: { lines } }) => {
            const sum = (n: number) => lines.slice(0, n).reduce((total, line) => total + line.height, 0)
            const next = { collapsed: sum(LINES), full: sum(lines.length) }
            setSize(next)
            height.set(open ? next.full : next.collapsed)
          }}
        >
          {text}
        </TsText>
      </View>
      <Animated.View style={more ? [{ overflow: 'hidden' }, animated] : undefined}>
        <TsText className="text-ts-text-2" numberOfLines={clamped ? LINES : undefined}>
          {text}
        </TsText>
      </Animated.View>
      {more ? (
        <Pressable
          accessibilityLabel={open ? 'Show less of the description' : 'Show all of the description'}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          hitSlop={{ bottom: 12, left: 12, right: 12, top: 4 }}
          onPress={toggle}
          style={({ pressed }) => ({ alignSelf: 'flex-start', opacity: pressed ? 0.6 : 1 })}
        >
          <TsText className="font-inter-semibold text-ts-accent">{open ? 'Less' : 'More'}</TsText>
        </Pressable>
      ) : null}
    </View>
  )
}
