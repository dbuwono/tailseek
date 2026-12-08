import '../global.css'

import { Tabs } from 'expo-router/js-tabs'
import { AppProviders } from '@/features/core/data-access/app-providers'
import { PixelTabBar } from '@/features/pixel/ui/pixel-tab-bar'
import { useTheme } from '@/features/shell/data-access/use-theme'

export default function Layout() {
  return (
    <AppProviders>
      <AppTabs />
    </AppProviders>
  )
}

const TAB_ICONS = { '(wallet)': 'wallet', settings: 'settings', tools: 'tools' } as const

function AppTabs() {
  const { backgroundColor } = useTheme()

  return (
    <Tabs
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor }, tabBarHideOnKeyboard: true }}
      tabBar={(props) => <PixelTabBar {...props} icons={TAB_ICONS} />}
    >
      <Tabs.Screen
        name="(wallet)"
        options={{
          title: 'Wallet',
        }}
      />
      <Tabs.Screen
        name="tools"
        options={{
          title: 'Tools',
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
        }}
      />
    </Tabs>
  )
}
