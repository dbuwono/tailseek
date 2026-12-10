import { useRouter } from 'expo-router'

import { useTabPath } from '@/features/core/data-access/use-tab-path'
import { tapSelection } from '@/features/ui/util/haptics'

/**
 * Opens the detail screen of a token, with a tick, in the stack of the tab you are in: every tab has a `token/[mint]`
 * screen, so Back returns to where the token was.
 */
export function useOpenToken() {
  const router = useRouter()
  const tabPath = useTabPath()
  return (mint: string) => {
    tapSelection()
    router.push(tabPath(`/token/${encodeURIComponent(mint)}`))
  }
}
