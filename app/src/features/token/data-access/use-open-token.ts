import { useRouter } from 'expo-router'

import { useTabPath } from '@/features/core/data-access/use-tab-path'
import { tapSelection } from '@/features/ui/util/haptics'

/** Open tokens in the current tab so Back returns to the original screen. */
export function useOpenToken() {
  const router = useRouter()
  const tabPath = useTabPath()
  return (mint: string) => {
    tapSelection()
    router.push(tabPath(`/token/${encodeURIComponent(mint)}`))
  }
}
