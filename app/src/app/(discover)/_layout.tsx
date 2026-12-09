import { Stack } from 'expo-router/stack'

export const unstable_settings = { initialRouteName: 'index' }

export default function DiscoverLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="explore" />
      <Stack.Screen name="room/[id]" />
      <Stack.Screen name="create" />
      <Stack.Screen name="room-qr/[id]" />
      <Stack.Screen name="watch/[id]" />
      <Stack.Screen name="scan" />
    </Stack>
  )
}
