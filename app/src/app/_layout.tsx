import '../global.css'

import { useQueryClient } from '@tanstack/react-query'
import { Tabs } from 'expo-router/js-tabs'
import { useEffect, useState } from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { AuthFeatureSignIn } from '@/features/auth/auth-feature-sign-in'
import { AuthFeatureTokenPicker } from '@/features/auth/auth-feature-token-picker'
import { useSession } from '@/features/auth/data-access/session-provider'
import { ConnectFeature } from '@/features/connect/connect-feature'
import { AppProviders } from '@/features/core/data-access/app-providers'
import { useWallet } from '@/features/core/data-access/use-wallet'
import { clearFix } from '@/features/discover/data-access/use-public-rooms'
import { usePushTap, usePushToken } from '@/features/push/data-access/use-push'
import { useClusterMismatch } from '@/features/rooms/data-access/use-demo-crew'
import { useRoomPresence } from '@/features/rooms/data-access/use-room-presence'
import { tabBarSpace, TabBarSpaceProvider } from '@/features/ui/data-access/use-tab-bar-space'
import { TsScreen } from '@/features/ui/ui/ts-screen'
import { TsState } from '@/features/ui/ui/ts-state'
import { TsTabBar } from '@/features/ui/ui/ts-tab-bar'
import { TsText } from '@/features/ui/ui/ts-text'
import { TS } from '@/features/ui/util/ts-colors'

export default function Layout() {
  return (
    <AppProviders>
      <AppTabs />
    </AppProviders>
  )
}

/** Discover and Explore share one route folder; Discover's index owns "/", so the app opens on it. */
const TAB_ICONS = { '(discover)': 'discover', '(explore)': 'explore', feed: 'feed', me: 'me' } as const

/** Caches that belong to the signed-in account's room. */
const ROOM_KEYS = new Set(['handshake', 'leaderboard', 'member', 'quests', 'room', 'waves'])

/** Shown while the account is being deleted, so the sign-in screen cannot start a new sign-in. */
function DeletingScreen() {
  return (
    <TsScreen>
      <View style={{ alignItems: 'center', flex: 1, gap: 16, justifyContent: 'center', padding: 24 }}>
        <ActivityIndicator color={TS.text2} />
        <TsText accessibilityLiveRegion="polite" className="text-ts-text-2">
          Deleting account…
        </TsText>
      </View>
    </TsScreen>
  )
}

/**
 * No wallet, no tabs: a signed-out start shows the Connect and sign-in screens, so deep links into tabs do not survive
 * it (use Tabs.Protected if they must). Android detaches hidden tabs by default, which tears down the map's GL surface
 * and redraws it on return, so detachInactiveScreens stays off.
 *
 * The tab bar floats over the screens, which run to the bottom edge behind it. TabBarSpaceProvider says how much the
 * bar covers: a list takes that as its bottom padding, and a panel, sheet or button at the bottom stays above it.
 */
function AppTabs() {
  const { account } = useWallet()
  const { deleting, session } = useSession()
  const client = useQueryClient()
  const signedIn = !!session
  const insets = useSafeAreaInsets()
  const wrongCluster = useClusterMismatch()
  // Keep the tab stack mounted so Back returns to the screen behind the picker.
  const [entered, setEntered] = useState(false)
  if (entered !== (entered ? !!session : !!session?.pickerDone)) setEntered(!entered)
  const pushReady = signedIn && !!session.pickerDone
  usePushToken(pushReady)
  usePushTap(pushReady)
  // Signed out, there is no stored room to heartbeat.
  useRoomPresence()
  useEffect(() => {
    if (signedIn) return
    client.removeQueries({ predicate: (q) => ROOM_KEYS.has(String(q.queryKey[0])) })
    clearFix()
  }, [client, signedIn])

  if (wrongCluster)
    return (
      <TsScreen>
        <TsState kind="empty" text="This app and its server are on different Solana networks." title="Wrong network" />
      </TsScreen>
    )
  if (!account) return <ConnectFeature />
  if (!session) return deleting ? <DeletingScreen /> : <AuthFeatureSignIn />
  if (!session.pickerDone && !entered) return <AuthFeatureTokenPicker />

  return (
    <TabBarSpaceProvider value={tabBarSpace(insets.bottom)}>
      <Tabs
        detachInactiveScreens={false}
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: TS.bg },
        }}
        tabBar={(props) => <TsTabBar {...props} icons={TAB_ICONS} />}
      >
        <Tabs.Screen name="(discover)" options={{ title: 'Discover' }} />
        <Tabs.Screen name="feed" options={{ title: 'Feed' }} />
        <Tabs.Screen name="(explore)" options={{ title: 'Explore' }} />
        <Tabs.Screen name="me" options={{ title: 'Me' }} />
      </Tabs>
      {session.pickerDone ? null : (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: TS.bg }]}>
          <AuthFeatureTokenPicker />
        </View>
      )}
    </TabBarSpaceProvider>
  )
}
