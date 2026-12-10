import { useRouter, useSegments } from 'expo-router'

import { tapSelection } from '@/features/ui/util/haptics'

/**
 * Opens the detail screen of a token, with a tick, in the stack of the tab you are in: every tab has a `token/[mint]`
 * screen, so Back returns to where the token was.
 */
export function useOpenToken() {
  const router = useRouter()
  const [tab] = useSegments()
  return (mint: string) => {
    tapSelection()
    router.push(`/${tab}/token/${encodeURIComponent(mint)}`)
  }
}
