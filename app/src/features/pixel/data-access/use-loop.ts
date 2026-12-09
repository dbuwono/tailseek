import { useEffect, useState } from 'react'
import { Animated, Easing } from 'react-native'

import { useReduceMotion } from '@/features/pixel/data-access/use-reduce-motion'

/**
 * An endless 0 to 1 linear loop on the native thread. It rests at 0 while `paused`, while `duration` (ms) is 0, and
 * when Reduce Motion is on.
 */
export function useLoop(duration: number, paused = false) {
  const reduce = useReduceMotion()
  const [value] = useState(() => new Animated.Value(0))

  useEffect(() => {
    value.setValue(0)
    if (reduce || paused || duration <= 0) return
    const loop = Animated.loop(
      Animated.timing(value, { duration, easing: Easing.linear, toValue: 1, useNativeDriver: true }),
    )
    loop.start()
    return () => loop.stop()
  }, [duration, paused, reduce, value])

  return value
}
