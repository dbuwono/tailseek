import { usePathname, useRouter } from 'expo-router'
import type { BottomTabBarProps } from 'expo-router/js-tabs'
import { Pressable, View } from 'react-native'

import { TS_TAB_BAR_GAP, TS_TAB_BAR_HEIGHT } from '@/features/ui/data-access/use-tab-bar-space'
import { TsIcon, type TsIconName } from '@/features/ui/ui/ts-icon'
import { TsText } from '@/features/ui/ui/ts-text'
import { TS, TS_GLASS_SHADOW } from '@/features/ui/util/ts-colors'

// ponytail: no blur library in the app, so the bar is solid white (0.98). Go back to glass if a blur view is added.
const GLASS = { backgroundColor: TS.glass, borderColor: TS.line, borderWidth: 1, boxShadow: TS_GLASS_SHADOW } as const

/**
 * The floating tab bar: a white pill 12 dp above the bottom inset with 16 dp side gaps, the active tab in an inner
 * pill, and a round scan button on its right. It floats over the screen and takes no room in the layout; screens leave
 * `useTabBarSpace()` free at the bottom. `icons` maps route names to icons.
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
      <View
        accessibilityRole="tablist"
        style={{ ...GLASS, borderRadius: 30, flex: 1, flexDirection: 'row', height: TS_TAB_BAR_HEIGHT, padding: 3 }}
      >
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key]
          const focused = state.index === index
          const label = typeof options.title === 'string' ? options.title : route.name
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
              style={{
                alignItems: 'center',
                backgroundColor: focused ? TS.tabOn : undefined,
                borderRadius: 26,
                flex: 1,
                gap: 2,
                justifyContent: 'center',
              }}
            >
              <TsIcon color={focused ? TS.accent : TS.text2} name={icons[route.name] ?? 'discover'} />
              <TsText
                className={focused ? 'font-inter-semibold text-ts-text' : 'font-inter-medium text-ts-text-2'}
                numberOfLines={1}
                style={{ fontSize: 11, lineHeight: 14 }}
              >
                {label}
              </TsText>
            </Pressable>
          )
        })}
      </View>
      <Pressable
        accessibilityLabel="Scan a room code"
        accessibilityRole="button"
        onPress={() => {
          if (pathname !== '/scan') router.push('/scan')
        }}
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
      </Pressable>
    </View>
  )
}
