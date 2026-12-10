import { useRouter, useSegments } from 'expo-router'

/** The tabs. Each has the `profile/[address]`, `dm/[address]` and `recap/[roomId]` routes in its own stack. */
const TABS = ['(discover)', '(explore)', 'feed', 'me'] as const

/** The tab of the screen you are on; Discover when the first segment is none of the tabs (a root screen). */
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

/** Opens the chat with a person in the stack of the tab you are in. */
export function useOpenChat() {
  const router = useRouter()
  const tab = useTab()
  return (address: string) => router.push(`/${tab}/dm/${address}`)
}

/** Opens a room's recap in the stack of the tab you are in. `replace` swaps the screen you are on, e.g. a closed room. */
export function useOpenRecap() {
  const router = useRouter()
  const tab = useTab()
  return (roomId: string, how: 'push' | 'replace' = 'push') => router[how](`/${tab}/recap/${roomId}`)
}
