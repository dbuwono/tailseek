import { useEffect, useState } from 'react'
import { Animated, Easing } from 'react-native'

import { useReduceMotion } from '@/features/pixel/data-access/use-reduce-motion'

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
