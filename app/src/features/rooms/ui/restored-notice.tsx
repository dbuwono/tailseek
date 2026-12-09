import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect } from 'react'
import { View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { PixelToast } from '@/features/pixel/ui/pixel-toast'

const SHOW_MS = 4000

/** Said on the map after a room you opened turned out to be over for you. */
export function RestoredNotice() {
  const { notice } = useLocalSearchParams<{ notice?: string }>()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const shown = notice === 'restored'
  useEffect(() => {
    if (!shown) return
    const timer = setTimeout(() => router.setParams({ notice: '' }), SHOW_MS)
    return () => clearTimeout(timer)
  }, [router, shown])
  if (!shown) return null
  return (
    <View pointerEvents="none" style={{ left: 12, position: 'absolute', right: 12, top: insets.top + 8 }}>
      <PixelToast text="No longer in this room." title="ROOM" />
    </View>
  )
}
