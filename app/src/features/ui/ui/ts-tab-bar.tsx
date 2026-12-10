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
import { TsBlip } from '@/features/ui/ui/ts-blip'
import { TsIcon, type TsIconName } from '@/features/ui/ui/ts-icon'
import { TS_SPRING, TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapLight, tapSelection } from '@/features/ui/util/haptics'
import { tabOnWidth, tabSlots } from '@/features/ui/util/tab-slots'
import { TS, TS_GLASS_SHADOW } from '@/features/ui/util/ts-colors'

// ponytail: no blur library in the app, so the bar is solid white (0.98). Go back to glass if a blur view is added.
const GLASS = { backgroundColor: TS.glass, borderColor: TS.line, borderWidth: 1, boxShadow: TS_GLASS_SHADOW } as const
const ICON = 22
/** The label of the active tab. It grows with the phone's font size only a little: the bar has a fixed height. */
const LABEL = { className: 'font-inter-semibold', maxFontSizeMultiplier: 1.3, numberOfLines: 1 } as const
const LABEL_STYLE = { fontSize: 14, lineHeight: 20 } as const

type TabProps = {
  focused: boolean
  icon: TsIconName
  label: string
  /** The width of this tab's capsule when it is the active one. */
  onWidth: number
  onPress: () => void
  reduce: boolean
  /** The width of the tab right now; undefined until the bar is measured, and the tabs then share the bar evenly. */
  width?: number
}

/**
 * One tab: only its icon in grey, or the white icon and label of the active tab with the blip on the icon's corner.
 * Its width, the label and the colours move on the one spring, in step with the capsule behind it, and the icon bumps
 * up once when its tab is picked. The first placement, and every change with Reduce Motion, is instant.
 */
function Tab({ focused, icon, label, onPress, onWidth, reduce, width }: TabProps) {
  const target = focused && width !== undefined ? 1 : 0
  const on = useSharedValue(target)
  const size = useSharedValue(width ?? 0)
  const bump = useSharedValue(1)
  const placed = useRef(false)
  const was = useRef(focused)
  useEffect(() => {
    const jump = reduce || !placed.current
    placed.current = width !== undefined
    on.set(jump ? target : withSpring(target, TS_SPRING))
    if (width !== undefined) size.set(jump ? width : withSpring(width, TS_SPRING))
    if (was.current === focused) return
    was.current = focused
    if (focused && !reduce) bump.set(withSequence(withTiming(1.12, { duration: 110 }), withSpring(1, TS_SPRING)))
  }, [bump, focused, on, reduce, size, target, width])
  // The icon and the label's box stand centred, 14 dp from each end of the capsule. The box is the 6 dp gap, the label
  // and 2 dp, so the label ends 16 dp from the right end.
  const room = Math.max(0, onWidth - ICON - 28)
  const sized = useAnimatedStyle(() => ({ width: size.get() }))
  const active = useAnimatedStyle(() => ({ opacity: on.get() }))
  const idle = useAnimatedStyle(() => ({ opacity: 1 - on.get() }))
  const bumped = useAnimatedStyle(() => ({ transform: [{ scale: bump.get() }] }))
  const labelled = useAnimatedStyle(() => ({ opacity: on.get(), width: on.get() * room }))
  return (
    <Animated.View style={width === undefined ? { flex: 1 } : sized}>
      <TsPressScale
        accessibilityLabel={label}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        onPress={onPress}
        scale={0.94}
        style={{ alignItems: 'center', flex: 1, flexDirection: 'row', justifyContent: 'center', overflow: 'hidden' }}
      >
        <Animated.View style={[{ height: ICON, width: ICON }, bumped]}>
          <Animated.View style={[{ position: 'absolute' }, idle]}>
            <TsIcon color={TS.text2} name={icon} size={ICON} />
          </Animated.View>
          <Animated.View style={active}>
            <TsIcon color={TS.surface} name={icon} size={ICON} />
          </Animated.View>
          <Animated.View style={[{ left: 14, position: 'absolute', top: -5 }, active]}>
            <TsBlip color={TS.accentOn} ring={TS.primary} />
          </Animated.View>
        </Animated.View>
        <Animated.View style={[{ overflow: 'hidden' }, labelled]}>
          {/* A fixed width: the text must not reflow while its box opens. */}
          <TsText {...LABEL} style={[LABEL_STYLE, { color: TS.surface, marginLeft: 6, width: Math.max(0, room - 8) }]}>
            {label}
          </TsText>
        </Animated.View>
      </TsPressScale>
    </Animated.View>
  )
}

/**
 * The floating tab bar: a white pill 56 dp tall, 12 dp above the bottom inset with 16 dp side gaps, and a round scan
 * button of the same height on its right. A tab is its icon; the active one is a black capsule with the icon, the
 * label and the jade blip, and a screen reader hears every tab's name. The capsule slides to the active tab and takes
 * its width on a spring, a tab shrinks a little while pressed, and a tab change ticks (a tap on the active tab does
 * not; it still sends `tabPress`, which pops that tab's stack). With Reduce Motion everything changes at once and the
 * haptics stay. The bar floats over the screen and takes no room in the layout; screens leave `useTabBarSpace()` free
 * at the bottom. `icons` maps route names to icons.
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
  const [barWidth, setBarWidth] = useState(0)
  const [labelWidths, setLabelWidths] = useState<Record<string, number>>({})
  const x = useSharedValue(0)
  const width = useSharedValue(0)
  const placed = useSharedValue(0)
  const tabs = state.routes.map((route) => {
    const { title } = descriptors[route.key].options
    return { key: route.key, label: typeof title === 'string' ? title : route.name, name: route.name }
  })
  // The capsule needs the width of the bar and of every label: until both are measured the tabs are plain icons.
  const measured = barWidth > 0 && tabs.every((tab) => labelWidths[tab.key] !== undefined)
  const slots = measured ? tabSlots(barWidth, tabs.length, state.index, labelWidths[tabs[state.index].key]) : null
  const slot = slots?.[state.index]
  const slotX = slot?.x
  const slotWidth = slot?.width
  useEffect(() => {
    if (slotX === undefined || slotWidth === undefined) return
    // The first placement, and every one with Reduce Motion, is a jump: the capsule must not fly in from the left edge.
    const jump = reduce || placed.get() === 0
    x.set(jump ? slotX : withSpring(slotX, TS_SPRING))
    width.set(jump ? slotWidth : withSpring(slotWidth, TS_SPRING))
    placed.set(1)
  }, [placed, reduce, slotWidth, slotX, width, x])
  const capsule = useAnimatedStyle(() => ({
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
      <View style={{ ...GLASS, borderRadius: TS_TAB_BAR_HEIGHT / 2, flex: 1, height: TS_TAB_BAR_HEIGHT, padding: 3 }}>
        {/* The labels at their natural width, unseen, in a row wide enough that none is cut: only to be measured. */}
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          pointerEvents="none"
          style={{ flexDirection: 'row', opacity: 0, position: 'absolute', width: 2000 }}
        >
          {tabs.map((tab) => (
            <TsText
              {...LABEL}
              key={tab.key}
              onLayout={(e) => {
                const w = Math.ceil(e.nativeEvent.layout.width)
                setLabelWidths((old) => (old[tab.key] === w ? old : { ...old, [tab.key]: w }))
              }}
              style={LABEL_STYLE}
            >
              {tab.label}
            </TsText>
          ))}
        </View>
        {/* The tabs and the capsule share this box, which has no border or padding, so a slot's `x` is the capsule's. */}
        <View
          accessibilityRole="tablist"
          onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}
          style={{ flex: 1, flexDirection: 'row' }}
        >
          <Animated.View
            style={[
              { backgroundColor: TS.primary, borderRadius: 24, bottom: 0, left: 0, position: 'absolute', top: 0 },
              capsule,
            ]}
          />
          {tabs.map((tab, index) => {
            const focused = state.index === index
            return (
              <Tab
                focused={focused}
                icon={icons[tab.name] ?? 'discover'}
                key={tab.key}
                label={tab.label}
                onPress={() => {
                  const event = emitter.emit({ canPreventDefault: true, target: tab.key, type: 'tabPress' })
                  if (focused || event.defaultPrevented) return
                  tapSelection()
                  navigateToTab(tab.key)
                }}
                onWidth={measured ? tabOnWidth(barWidth, tabs.length, labelWidths[tab.key]) : 0}
                reduce={reduce}
                width={slots?.[index].width}
              />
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
        <TsIcon name="scan" size={ICON} />
      </TsPressScale>
    </View>
  )
}
