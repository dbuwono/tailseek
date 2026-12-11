import { Stack } from 'expo-router/stack'

import { TsTabScreen } from '@/features/ui/ui/ts-tab-screen'

/** One stack per tab: a room opened from Explore stays in the Explore tab, so Back returns to the list. */
export const unstable_settings = { anchor: 'index', explore: { anchor: 'explore' } }

export default function DiscoverLayout() {
  return (
    <Stack screenLayout={TsTabScreen} screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="explore" />
      <Stack.Screen name="rooms" />
      <Stack.Screen name="index-week" />
      <Stack.Screen name="room/[id]" />
      <Stack.Screen name="create" />
      <Stack.Screen name="room-qr/[id]" />
      <Stack.Screen name="watch/[id]" />
      <Stack.Screen name="scan" />
      <Stack.Screen name="profile/[address]" />
      <Stack.Screen name="dm/[address]" />
      <Stack.Screen name="recap/[roomId]" />
      <Stack.Screen name="token/[mint]" />
    </Stack>
  )
}
