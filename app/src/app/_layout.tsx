import '../global.css'

import { useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { Tabs } from 'expo-router/js-tabs'
import { useEffect } from 'react'
import { View } from 'react-native'

import { AuthFeatureSignIn } from '@/features/auth/auth-feature-sign-in'
import { AuthFeatureTokenPicker } from '@/features/auth/auth-feature-token-picker'
import { useSession } from '@/features/auth/data-access/session-provider'
import { ConnectFeature } from '@/features/connect/connect-feature'
import { AppProviders } from '@/features/core/data-access/app-providers'
import { clearFix } from '@/features/discover/data-access/use-public-rooms'
import { NightSky } from '@/features/pixel/ui/night-sky'
import { PixelTabBar } from '@/features/pixel/ui/pixel-tab-bar'
import { PixelText } from '@/features/pixel/ui/pixel-text'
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

/** Caches that belong to the signed-in account's room. */
const ROOM_KEYS = new Set(['handshake', 'leaderboard', 'member', 'quests', 'room', 'waves'])

/** Shown while the account is being deleted, so the sign-in screen cannot start a new sign-in. */
function DeletingScreen() {
  return (
    <NightSky>
      <View className="flex-1 items-center justify-center p-6">
        <PixelText accessibilityLiveRegion="polite" variant="title">
          Deleting account…
        </PixelText>
      </View>
    </NightSky>
  )
}

function AppTabs() {
  const { backgroundColor } = useTheme()
  const { account } = useMobileWallet()
  const { deleting, session } = useSession()
  const client = useQueryClient()
  const signedIn = !!session
  useEffect(() => {
    if (signedIn) return
    client.removeQueries({ predicate: (q) => ROOM_KEYS.has(String(q.queryKey[0])) })
    clearFix()
  }, [client, signedIn])

  // ponytail: no wallet, no tabs. Move to Tabs.Protected if deep links into tabs must survive a signed-out start.
  if (!account) return <ConnectFeature />
  if (!session) return deleting ? <DeletingScreen /> : <AuthFeatureSignIn />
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
