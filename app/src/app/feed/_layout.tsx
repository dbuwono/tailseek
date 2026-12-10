import { Stack } from 'expo-router/stack'

export default function FeedLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="profile/[address]" />
      <Stack.Screen name="dm/[address]" />
      <Stack.Screen name="recap/[roomId]" />
      <Stack.Screen name="room/[id]" />
      <Stack.Screen name="watch/[id]" />
      <Stack.Screen name="scan" />
      <Stack.Screen name="token/[mint]" />
    </Stack>
  )
}
