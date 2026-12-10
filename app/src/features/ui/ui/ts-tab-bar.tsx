import { usePathname, useRouter } from 'expo-router'
import type { BottomTabBarProps } from 'expo-router/js-tabs'
import { type ReactNode, useEffect, useRef, useState } from 'react'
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
import { isChatPath, tabLayout, type TabSlot, TS_TAB_LABEL_SCALE } from '@/features/ui/util/tab-slots'
import { TS, TS_GLASS_SHADOW } from '@/features/ui/util/ts-colors'

// ponytail: no blur library in the app, so the bar is solid white (0.98). Go back to glass if a blur view is added.
const GLASS = { backgroundColor: TS.glass, borderColor: TS.line, borderWidth: 1, boxShadow: TS_GLASS_SHADOW } as const
const ICON = 22
/** The tabs and the capsule: the bar less its 1 dp edge and 3 dp padding on each side. */
const TAB_HEIGHT = TS_TAB_BAR_HEIGHT - 8
const LABEL = { className: 'font-inter-semibold', maxFontSizeMultiplier: TS_TAB_LABEL_SCALE, numberOfLines: 1 } as const
const LABEL_STYLE = { fontSize: 14, lineHeight: 20 } as const
const CAPSULE = { backgroundColor: TS.primary, borderRadius: TAB_HEIGHT / 2 } as const

/**
 * The black capsule behind the active tab. It mounts once the bar is measured, already in place, and from then on
 * slides to the active slot and takes its width on the one spring; with Reduce Motion it jumps.
 */
function Capsule({ reduce, slot }: { reduce: boolean; slot: TabSlot }) {
  const x = useSharedValue(slot.x)
  const width = useSharedValue(slot.width)
  useEffect(() => {
    x.set(reduce ? slot.x : withSpring(slot.x, TS_SPRING))
    width.set(reduce ? slot.width : withSpring(slot.width, TS_SPRING))
  }, [reduce, slot.width, slot.x, width, x])
  const moved = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }], width: width.get() }))
  return <Animated.View style={[{ ...CAPSULE, bottom: 0, left: 0, position: 'absolute', top: 0 }, moved]} />
}

/** A tab's box at a width that follows `width` on the one spring. It mounts at that width: there is no frame at 0. */
function Sized({ children, reduce, width }: { children: ReactNode; reduce: boolean; width: number }) {
  const size = useSharedValue(width)
  useEffect(() => {
    size.set(reduce ? width : withSpring(width, TS_SPRING))
  }, [reduce, size, width])
  return <Animated.View style={useAnimatedStyle(() => ({ width: size.get() }))}>{children}</Animated.View>
}

type TabProps = {
  focused: boolean
  icon: TsIconName
  label: string
  /** The width of this tab's capsule when it is the active one; 0 until the bar is measured. */
  onWidth: number
  onPress: () => void
  reduce: boolean
  /** The width of the tab right now; undefined until the bar is measured, and the tabs then share the bar evenly. */
  width?: number
}

/**
 * One tab: only its icon in grey, or the white icon and label of the active tab with the blip on the icon's corner.
 * Its width, the label and the colours move on the one spring, in step with the capsule behind it, and the icon bumps
 * up once when its tab is picked; every change with Reduce Motion is instant. Until the bar is measured the active
 * tab is already black and white, at an even share of the bar and without its label.
 */
function Tab({ focused, icon, label, onPress, onWidth, reduce, width }: TabProps) {
  const target = focused ? 1 : 0
  const on = useSharedValue(target)
  const bump = useSharedValue(1)
  const was = useRef(focused)
  useEffect(() => {
    on.set(reduce ? target : withSpring(target, TS_SPRING))
    if (was.current === focused) return
    was.current = focused
    if (focused && !reduce) bump.set(withSequence(withTiming(1.12, { duration: 110 }), withSpring(1, TS_SPRING)))
  }, [bump, focused, on, reduce, target])
  // The icon and the label's box stand centred, 14 dp from each end of the capsule. The box is the 6 dp gap, the label
  // and 2 dp, so the label ends 16 dp from the right end.
  const room = Math.max(0, onWidth - ICON - 28)
  const active = useAnimatedStyle(() => ({ opacity: on.get() }))
  const idle = useAnimatedStyle(() => ({ opacity: 1 - on.get() }))
  const bumped = useAnimatedStyle(() => ({ transform: [{ scale: bump.get() }] }))
  const labelled = useAnimatedStyle(() => ({ opacity: on.get(), width: on.get() * room }))
  const tab = (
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
  )
  if (width === undefined) return <View style={[{ flex: 1 }, focused ? CAPSULE : null]}>{tab}</View>
  return (
    <Sized reduce={reduce} width={width}>
      {tab}
    </Sized>
  )
}

/**
 * The floating tab bar: a white pill 56 dp tall, 12 dp above the bottom inset with 16 dp side gaps, and a round scan
 * button of the same height on its right. A tab is its icon; the active one is a black capsule with the icon, the
 * label and the jade blip, and a screen reader hears every tab's name. The capsule slides to the active tab and takes
 * its width on a spring, a tab shrinks a little while pressed, and a tab change ticks (a tap on the active tab does
 * not; it still sends `tabPress`, which pops that tab's stack). With Reduce Motion everything changes at once and the
 * haptics stay. The bar floats over the screen and takes no room in the layout; screens leave `useTabBarSpace()` free
 * at the bottom; on a chat thread it slides down out of the way. `icons` maps route names to icons.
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
  // A chat (`…/dm/<address>`) keeps its composer at the bottom, so the bar slides away there.
  const hidden = isChatPath(pathname)
  const away = useSharedValue(hidden ? 1 : 0)
  useEffect(() => {
    away.set(reduce ? Number(hidden) : withTiming(Number(hidden), { duration: 200 }))
  }, [away, hidden, reduce])
  const drop = TS_TAB_BAR_HEIGHT + TS_TAB_BAR_GAP + insets.bottom
  const slid = useAnimatedStyle(() => ({ opacity: 1 - away.get(), transform: [{ translateY: away.get() * drop }] }))
  const [barWidth, setBarWidth] = useState(0)
  const [labelWidths, setLabelWidths] = useState<Record<string, number>>({})
  const tabs = state.routes.map((route) => {
    const { title } = descriptors[route.key].options
    return { key: route.key, label: typeof title === 'string' ? title : route.name, name: route.name }
  })
  const layout = tabLayout(
    barWidth,
    tabs.map((tab) => labelWidths[tab.key]),
    state.index,
  )

  return (
    <Animated.View
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
      pointerEvents={hidden ? 'none' : 'box-none'}
      style={[
        {
          bottom: insets.bottom + TS_TAB_BAR_GAP,
          flexDirection: 'row',
          gap: 8,
          left: 16,
          position: 'absolute',
          right: 16,
        },
        slid,
      ]}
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
          {layout ? <Capsule reduce={reduce} slot={layout.slots[state.index]} /> : null}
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
                onWidth={layout?.onWidths[index] ?? 0}
                reduce={reduce}
                width={layout?.slots[index].width}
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
          // The scanner opens in the stack of the tab you are in, so Back returns there and the tab stays lit.
          if (pathname !== '/scan') router.push(`/${state.routes[state.index].name}/scan`)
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
    </Animated.View>
  )
}
