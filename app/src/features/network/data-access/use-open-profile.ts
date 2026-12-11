import { useRouter, useSegments } from 'expo-router'

const TABS = ['(discover)', '(explore)', 'feed', 'me'] as const

function useTab(): (typeof TABS)[number] {
  const [first] = useSegments() as string[]
  return TABS.find((tab) => tab === first) ?? '(discover)'
}

/** Opens a person's profile in the stack of the tab you are in, so Back returns to where you were. */
export function useOpenProfile() {
  const router = useRouter()
  const tab = useTab()
  return (address: string) => router.push(`/${tab}/profile/${address}`)
}

export function useOpenChat() {
  const router = useRouter()
  const tab = useTab()
  return (address: string) => router.push(`/${tab}/dm/${address}`)
}

export function useOpenRecap() {
  const router = useRouter()
  const tab = useTab()
  return (roomId: string, how: 'push' | 'replace' = 'push') => router[how](`/${tab}/recap/${roomId}`)
}
