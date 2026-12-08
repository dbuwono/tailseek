import type { BottomTabBarProps } from 'expo-router/js-tabs'
import { useEffect, useState } from 'react'
import { Animated, Pressable, View } from 'react-native'

import { useReduceMotion } from '@/features/pixel/data-access/use-reduce-motion'
import { PixelIcon } from '@/features/pixel/ui/pixel-art'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import type { PixelIconName } from '@/features/pixel/util/pixel-art'
import { PX } from '@/features/pixel/util/pixel-colors'

const H = 60
const N = 4 // pixel notch at each corner

/** Two overlapping rects give a box with square-notched corners that stay see-through. */
function Notched({ color, glow }: { color: string; glow?: string }) {
  return (
    <>
      <View style={{ backgroundColor: color, bottom: N, left: 0, position: 'absolute', right: 0, top: N }} />
      <View
        style={{
          backgroundColor: color,
          bottom: 0,
          boxShadow: glow,
          left: N,
          position: 'absolute',
          right: N,
          top: 0,
        }}
      />
    </>
  )
}

/**
 * A floating pill tab bar. One spring drives everything on the native thread: the highlight slides to the active tab
 * and the active icon lifts a little. It stands still when Reduce Motion is on. `icons` maps route names to icons.
 */
export function PixelTabBar({
  descriptors,
  emitter,
  icons,
  insets,
  navigateToTab,
  state,
}: BottomTabBarProps & { icons: Record<string, PixelIconName> }) {
  const reduce = useReduceMotion()
  const [pos] = useState(() => new Animated.Value(state.index))
  const [width, setWidth] = useState(0)
  const tabW = width / state.routes.length

  useEffect(() => {
    if (reduce) pos.setValue(state.index)
    else
      Animated.spring(pos, {
        damping: 16,
        mass: 0.6,
        stiffness: 220,
        toValue: state.index,
        useNativeDriver: true,
      }).start()
  }, [pos, reduce, state.index])

  return (
    <View
      style={{ backgroundColor: PX.night, paddingBottom: insets.bottom + 10, paddingHorizontal: 16, paddingTop: 8 }}
    >
      <View
        accessibilityRole="tablist"
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={{ flexDirection: 'row', height: H }}
      >
        <Notched color={PX.edge} />
        <View style={{ bottom: 2, left: 2, position: 'absolute', right: 2, top: 2 }}>
          <Notched color={PX.panel} />
        </View>
        {width > 0 ? (
          <Animated.View
            style={{
              bottom: 6,
              left: 6,
              position: 'absolute',
              top: 6,
              transform: [{ translateX: Animated.multiply(pos, tabW) }],
              width: tabW - 12,
            }}
          >
            <Notched color={PX.raised} />
            <View
              style={{
                backgroundImage: `linear-gradient(90deg, ${PX.amber}, ${PX.magenta})`,
                bottom: 0,
                height: 3,
                left: N + 6,
                position: 'absolute',
                right: N + 6,
              }}
            />
          </Animated.View>
        ) : null}
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key]
          const focused = state.index === index
          const label = typeof options.title === 'string' ? options.title : route.name
          const lift = pos.interpolate({
            extrapolate: 'clamp',
            inputRange: [index - 1, index, index + 1],
            outputRange: [0, 1, 0],
          })
          return (
            <Pressable
              accessibilityLabel={label}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              key={route.key}
              onPress={() => {
                const event = emitter.emit({ canPreventDefault: true, target: route.key, type: 'tabPress' })
                if (!focused && !event.defaultPrevented) navigateToTab(route.key)
              }}
              style={{ alignItems: 'center', flex: 1, gap: 5, justifyContent: 'center' }}
            >
              <Animated.View
                style={{
                  filter: focused ? `drop-shadow(0 0 6px ${PX.orange})` : undefined,
                  transform: [
                    { translateY: Animated.multiply(lift, -2) },
                    { scale: Animated.add(1, Animated.multiply(lift, 0.18)) },
                  ],
                }}
              >
                <PixelIcon color={focused ? PX.cream : PX.dim} name={icons[route.name] ?? 'radar'} />
              </Animated.View>
              <PixelText style={{ color: focused ? PX.cream : PX.dim, fontSize: 9 }} variant="button">
                {label.toUpperCase()}
              </PixelText>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}
