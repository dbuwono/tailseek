import { Stack } from 'expo-router/stack'

import { PX } from '@/features/pixel/util/pixel-colors'
import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'

/** The feed itself scrolls under the floating tab bar; the night screens pushed on top of it end above the bar. */
export default function FeedLayout() {
  const night = { contentStyle: { backgroundColor: PX.night, paddingBottom: useTabBarSpace() } }
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="profile/[address]" options={night} />
      <Stack.Screen name="recap/[roomId]" options={night} />
    </Stack>
  )
}
