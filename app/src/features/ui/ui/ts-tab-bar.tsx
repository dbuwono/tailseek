import { usePathname, useRouter } from 'expo-router'
import type { BottomTabBarProps } from 'expo-router/js-tabs'
import { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated'

import { TS_TAB_BAR_GAP, TS_TAB_BAR_HEIGHT } from '@/features/ui/data-access/use-tab-bar-space'
import { TsIcon, type TsIconName } from '@/features/ui/ui/ts-icon'
import { TS_SPRING, TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapLight, tapSelection } from '@/features/ui/util/haptics'
import { TS, TS_GLASS_SHADOW } from '@/features/ui/util/ts-colors'

// ponytail: no blur library in the app, so the bar is solid white (0.98). Go back to glass if a blur view is added.
const GLASS = { backgroundColor: TS.glass, borderColor: TS.line, borderWidth: 1, boxShadow: TS_GLASS_SHADOW } as const
const FADE = { duration: 180 } as const
const LABEL = { fontSize: 11, lineHeight: 14 } as const

type TabProps = { focused: boolean; icon: TsIconName; label: string }

/**
 * The icon and label of one tab. The grey and the active look lie on top of each other and cross-fade, and the icon
 * bumps up once when its tab is picked. Both are instant with Reduce Motion.
 */
function Tab({ focused, icon, label }: TabProps) {
  const reduce = useReducedMotion()
  const on = useSharedValue(focused ? 1 : 0)
  const bump = useSharedValue(1)
  const was = useRef(focused)
  useEffect(() => {
    if (was.current === focused) return
    was.current = focused
    on.set(reduce ? (focused ? 1 : 0) : withTiming(focused ? 1 : 0, FADE))
    if (focused && !reduce) bump.set(withSequence(withTiming(1.12, { duration: 110 }), withSpring(1, TS_SPRING)))
  }, [bump, focused, on, reduce])
  const active = useAnimatedStyle(() => ({ opacity: on.get() }))
  const idle = useAnimatedStyle(() => ({ opacity: 1 - on.get() }))
  const bumped = useAnimatedStyle(() => ({ transform: [{ scale: bump.get() }] }))
  return (
    <>
      <Animated.View style={[{ height: 22, width: 22 }, bumped]}>
        <Animated.View style={[{ position: 'absolute' }, idle]}>
          <TsIcon color={TS.text2} name={icon} />
        </Animated.View>
        <Animated.View style={active}>
          <TsIcon color={TS.accent} name={icon} />
        </Animated.View>
      </Animated.View>
      <View>
        <Animated.View style={idle}>
          <TsText className="font-inter-medium text-ts-text-2" numberOfLines={1} style={LABEL}>
            {label}
          </TsText>
        </Animated.View>
        {/* Semibold runs a little wider than medium: the overlay reaches past the grey label and centres on it. */}
        <Animated.View style={[{ left: -12, position: 'absolute', right: -12 }, active]}>
          <TsText className="text-center font-inter-semibold" numberOfLines={1} style={LABEL}>
            {label}
          </TsText>
        </Animated.View>
      </View>
    </>
  )
}

/**
 * The floating tab bar: a white pill 12 dp above the bottom inset with 16 dp side gaps, and a round scan button on its
 * right. The inner pill slides to the active tab on a spring, a tab shrinks a little while pressed, and a tab change
 * ticks (a tap on the active tab does not; it still sends `tabPress`, which pops that tab's stack). With Reduce Motion
 * everything changes at once and the haptics stay. The bar floats over the screen and takes no room in the layout;
 * screens leave `useTabBarSpace()` free at the bottom. `icons` maps route names to icons.
 */
export function TsTabBar({
  descriptors,
  emitter,
  icons,
  insets,
  navigateToTab,
  state,
}: BottomTabBarProps & { icons: Record<string, TsIconName> }) {
  const router = useRouter()
  const pathname = usePathname()
  const reduce = useReducedMotion()
  const [slots, setSlots] = useState<Record<string, { width: number; x: number }>>({})
  const x = useSharedValue(0)
  const width = useSharedValue(0)
  const placed = useSharedValue(0)
  const slot = slots[state.routes[state.index].key]
  useEffect(() => {
    if (!slot) return
    // The first placement, and every one with Reduce Motion, is a jump: the pill must not fly in from the left edge.
    const jump = reduce || placed.get() === 0
    x.set(jump ? slot.x : withSpring(slot.x, TS_SPRING))
    width.set(jump ? slot.width : withSpring(slot.width, TS_SPRING))
    placed.set(1)
  }, [placed, reduce, slot, width, x])
  const pill = useAnimatedStyle(() => ({
    opacity: placed.get(),
    transform: [{ translateX: x.get() }],
    width: width.get(),
  }))

  return (
    <View
      pointerEvents="box-none"
      style={{
        bottom: insets.bottom + TS_TAB_BAR_GAP,
        flexDirection: 'row',
        gap: 8,
        left: 16,
        position: 'absolute',
        right: 16,
      }}
    >
      <View style={{ ...GLASS, borderRadius: 30, flex: 1, height: TS_TAB_BAR_HEIGHT, padding: 3 }}>
        {/* The tabs and the pill share this box, which has no border or padding, so a tab's `x` is the pill's `x`. */}
        <View accessibilityRole="tablist" style={{ flex: 1, flexDirection: 'row' }}>
          <Animated.View
            style={[
              { backgroundColor: TS.tabOn, borderRadius: 26, bottom: 0, left: 0, position: 'absolute', top: 0 },
              pill,
            ]}
          />
          {state.routes.map((route, index) => {
            const { options } = descriptors[route.key]
            const focused = state.index === index
            const label = typeof options.title === 'string' ? options.title : route.name
            return (
              <TsPressScale
                accessibilityLabel={label}
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                key={route.key}
                onLayout={(e) => {
                  const { width: w, x: left } = e.nativeEvent.layout
                  setSlots((old) =>
                    old[route.key]?.x === left && old[route.key]?.width === w
                      ? old
                      : { ...old, [route.key]: { width: w, x: left } },
                  )
                }}
                onPress={() => {
                  const event = emitter.emit({ canPreventDefault: true, target: route.key, type: 'tabPress' })
                  if (focused || event.defaultPrevented) return
                  tapSelection()
                  navigateToTab(route.key)
                }}
                scale={0.94}
                style={{ alignItems: 'center', flex: 1, gap: 2, justifyContent: 'center' }}
              >
                <Tab focused={focused} icon={icons[route.name] ?? 'discover'} label={label} />
              </TsPressScale>
            )
          })}
        </View>
      </View>
      <TsPressScale
        accessibilityLabel="Scan a room code"
        accessibilityRole="button"
        onPress={() => {
          tapLight()
          if (pathname !== '/scan') router.push('/scan')
        }}
        scale={0.94}
        style={{
          ...GLASS,
          alignItems: 'center',
          borderRadius: TS_TAB_BAR_HEIGHT / 2,
          height: TS_TAB_BAR_HEIGHT,
          justifyContent: 'center',
          width: TS_TAB_BAR_HEIGHT,
        }}
      >
        <TsIcon name="scan" size={24} />
      </TsPressScale>
    </View>
  )
}
