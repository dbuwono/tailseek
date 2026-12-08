import { Stack } from 'expo-router/stack'

export default function DiscoverLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="explore" />
      <Stack.Screen name="room/[id]" />
    </Stack>
  )
}
