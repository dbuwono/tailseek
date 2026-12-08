import * as SystemUI from 'expo-system-ui'
import { useEffect } from 'react'
import { Uniwind } from 'uniwind'

import { PX } from '@/features/pixel/util/pixel-colors'

// The app has one theme, night. heroui reads its dark variables, which global.css maps to the night palette.
Uniwind.setTheme('dark')

const navigationHeaderOptions = {
  headerShadowVisible: false,
  headerStyle: { backgroundColor: PX.night },
  headerTintColor: PX.amber,
  headerTitleAlign: 'left',
  headerTitleStyle: { color: PX.cream, fontFamily: 'Silkscreen-Regular' },
} as const

export function useTheme() {
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(PX.night).catch(() => undefined)
  }, [])

  return {
    backgroundColor: PX.night,
    foregroundColor: PX.cream,
    mutedColor: PX.lavender,
    navigationHeaderOptions,
    tintColor: PX.amber,
  }
}
