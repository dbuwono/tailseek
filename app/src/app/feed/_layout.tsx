import { Stack } from 'expo-router/stack'

export default function FeedLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="profile/[address]" />
      <Stack.Screen name="dm/[address]" />
      <Stack.Screen name="recap/[roomId]" />
      <Stack.Screen name="token/[mint]" />
    </Stack>
  )
}
