import { useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { Animated, AppState, View } from 'react-native'

import { useLoop } from '@/features/pixel/data-access/use-loop'
import { PX } from '@/features/pixel/util/pixel-colors'
import { PixelText } from '@/features/pixel/ui/pixel-text'

const SPEED_DP_PER_S = 40

/**
 * The LED news line at the bottom of a HUD screen. A native-driver translateX loop (mobile conventions: endless
 * loops use Animated, transform only) that stops when the screen is blurred, the app is in the background, or
 * Reduce Motion is on; then the line just sits still.
 */
export function PixelTicker({ text }: { text: string }) {
  const [width, setWidth] = useState(0)
  const [focused, setFocused] = useState(true)
  const [active, setActive] = useState(AppState.currentState === 'active')

  useFocusEffect(
    useCallback(() => {
      setFocused(true)
      return () => setFocused(false)
    }, []),
  )

  useEffect(() => {
    const app = AppState.addEventListener('change', (s) => setActive(s === 'active'))
    return () => app.remove()
  }, [])

  const progress = useLoop((width / SPEED_DP_PER_S) * 1000, !focused || !active)
  const x = progress.interpolate({ inputRange: [0, 1], outputRange: [0, -width] })

  const line = `${text}  ■  `

  return (
    <View
      accessibilityLabel={text}
      accessible
      style={{
        backgroundColor: PX.abyss,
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
