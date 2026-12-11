import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'

const AnimatedPressable = Animated.createAnimatedComponent(Pressable)

export const TS_SPRING = { damping: 18, overshootClamping: true, stiffness: 220 } as const

type TsPressScaleProps = Omit<PressableProps, 'style'> & {
  scale?: number
  style?: StyleProp<ViewStyle>
}

export function TsPressScale({ onPressIn, onPressOut, scale = 0.97, style, ...props }: TsPressScaleProps) {
  const reduce = useReducedMotion()
  const size = useSharedValue(1)
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: size.get() }] }))
  return (
    <AnimatedPressable
      onPressIn={(e) => {
        if (!reduce) size.set(withTiming(scale, { duration: 90 }))
        onPressIn?.(e)
      }}
      onPressOut={(e) => {
        size.set(reduce ? 1 : withSpring(1, TS_SPRING))
        onPressOut?.(e)
      }}
      style={[style, animated]}
      {...props}
    />
  )
}
