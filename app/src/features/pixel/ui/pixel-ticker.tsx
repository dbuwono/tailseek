import { useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { AccessibilityInfo, Animated, AppState, Easing, View } from 'react-native'

import { PX } from '@/features/pixel/util/pixel-colors'
import { PixelText } from '@/features/pixel/ui/pixel-text'

const SPEED_DP_PER_S = 40

/**
 * The LED news line at the bottom of a HUD screen. A native-driver translateX loop (mobile conventions: endless
 * loops use Animated, transform only) that stops when the screen is blurred, the app is in the background, or
 * Reduce Motion is on; then the line just sits still.
 */
export function PixelTicker({ text }: { text: string }) {
  const [x] = useState(() => new Animated.Value(0))
  const [width, setWidth] = useState(0)
  const [focused, setFocused] = useState(true)
  const [active, setActive] = useState(AppState.currentState === 'active')
  const [reduceMotion, setReduceMotion] = useState(false)

  useFocusEffect(
    useCallback(() => {
      setFocused(true)
      return () => setFocused(false)
    }, []),
  )

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion)
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion)
    const app = AppState.addEventListener('change', (s) => setActive(s === 'active'))
    return () => {
      motion.remove()
      app.remove()
    }
  }, [])

  useEffect(() => {
    x.setValue(0)
    if (!width || !focused || !active || reduceMotion) return
    const loop = Animated.loop(
      Animated.timing(x, {
        duration: (width / SPEED_DP_PER_S) * 1000,
        easing: Easing.linear,
        toValue: -width,
        useNativeDriver: true,
      }),
    )
    loop.start()
    return () => loop.stop()
  }, [active, focused, reduceMotion, width, x])

  const line = `${text}  ■  `

  return (
    <View
      accessibilityLabel={text}
      accessible
      style={{
        backgroundColor: '#0B0518',
        borderColor: PX.edge,
        borderWidth: 3,
        height: 36,
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      <Animated.View
        importantForAccessibility="no-hide-descendants"
        style={{
          alignItems: 'center',
          bottom: 0,
          flexDirection: 'row',
          left: 0,
          position: 'absolute',
          top: 0,
          transform: [{ translateX: x }],
        }}
      >
        <PixelText
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          style={{ flexShrink: 0, textShadowColor: PX.orange, textShadowRadius: 8 }}
          variant="number"
        >
          {line}
        </PixelText>
        <PixelText style={{ flexShrink: 0, textShadowColor: PX.orange, textShadowRadius: 8 }} variant="number">
          {line}
        </PixelText>
      </Animated.View>
    </View>
  )
}
