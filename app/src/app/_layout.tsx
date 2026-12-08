import '../global.css'

import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { Tabs } from 'expo-router/js-tabs'

import { AuthFeatureSignIn } from '@/features/auth/auth-feature-sign-in'
import { AuthFeatureTokenPicker } from '@/features/auth/auth-feature-token-picker'
import { useSession } from '@/features/auth/data-access/session-provider'
import { ConnectFeature } from '@/features/connect/connect-feature'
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

// Discover is a pathless group so its index owns "/": the app opens on it. Wallet lives at /wallet.
const TAB_ICONS = {
  '(discover)': 'rooms',
  me: 'me',
  settings: 'settings',
  tools: 'tools',
  wallet: 'wallet',
} as const

function AppTabs() {
  const { backgroundColor } = useTheme()
  const { account } = useMobileWallet()
  const { session } = useSession()

  // ponytail: no wallet, no tabs. Move to Tabs.Protected if deep links into tabs must survive a signed-out start.
  if (!account) return <ConnectFeature />
  if (!session) return <AuthFeatureSignIn />
  if (!session.pickerDone) return <AuthFeatureTokenPicker />

  return (
    <Tabs
      // Android detaches hidden tabs by default, which tears down the map's GL surface and redraws it on return.
      detachInactiveScreens={false}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor }, tabBarHideOnKeyboard: true }}
      tabBar={(props) => <PixelTabBar {...props} icons={TAB_ICONS} />}
    >
      <Tabs.Screen name="(discover)" options={{ title: 'Discover' }} />
      <Tabs.Screen name="me" options={{ title: 'Me' }} />
      {/* Protected keeps these out of the tab bar and unreachable (links included) in a release build. */}
      <Tabs.Protected guard={__DEV__}>
        <Tabs.Screen name="wallet" options={{ title: 'Wallet' }} />
        <Tabs.Screen name="tools" options={{ title: 'Tools' }} />
        <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
      </Tabs.Protected>
    </Tabs>
  )
}
