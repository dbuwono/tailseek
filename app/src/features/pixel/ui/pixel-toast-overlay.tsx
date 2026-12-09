import type { ComponentProps } from 'react'
import { View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { PixelToast } from '@/features/pixel/ui/pixel-toast'
import { GUTTER } from '@/features/pixel/util/pixel-layout'

/** Clears a `PixelHeader` below the status bar. */
const BELOW_HEADER = 64

/** A `PixelToast` floating at the top of the screen, `top` below the safe area; it never takes touches. */
export function PixelToastOverlay({
  top = BELOW_HEADER,
  ...toast
}: ComponentProps<typeof PixelToast> & { top?: number }) {
  const insets = useSafeAreaInsets()
  return (
    <View
      pointerEvents="none"
      style={{ left: GUTTER, position: 'absolute', right: GUTTER, top: insets.top + top, zIndex: 10 }}
    >
      <PixelToast {...toast} />
    </View>
  )
}
