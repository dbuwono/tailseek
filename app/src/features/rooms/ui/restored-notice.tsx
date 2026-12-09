import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect } from 'react'

import { PixelToastOverlay } from '@/features/pixel/ui/pixel-toast-overlay'

const SHOW_MS = 4000
const TOP = 8

/** Said on the map after a room you opened turned out to be over for you. */
export function RestoredNotice() {
  const { notice } = useLocalSearchParams<{ notice?: string }>()
  const router = useRouter()
  const shown = notice === 'restored'
  useEffect(() => {
    if (!shown) return
    const timer = setTimeout(() => router.setParams({ notice: '' }), SHOW_MS)
    return () => clearTimeout(timer)
  }, [router, shown])
  if (!shown) return null
  return <PixelToastOverlay text="No longer in this room." title="ROOM" top={TOP} />
}
