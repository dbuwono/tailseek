import type { PropsWithChildren } from 'react'
import { type StyleProp, View, type ViewStyle } from 'react-native'

import { PIXEL_TONES, PX } from '@/features/pixel/util/pixel-colors'
import { PixelBevel } from '@/features/pixel/ui/pixel-bevel'

type PixelFrameProps = PropsWithChildren<{
  /** Draw a navy screen inside the frame (the HUD display); off for a plain light-blue panel. */
  screen?: boolean
  style?: StyleProp<ViewStyle>
}>

/** The light-blue bevel frame of the HUD. With `screen`, it holds the navy display the content sits on. */
export function PixelFrame({ children, screen, style }: PixelFrameProps) {
  return (
    <PixelBevel edge={4} notch={PX.body} style={style} tone={PIXEL_TONES.frame}>
      <View style={{ flexGrow: 1, padding: 8 }}>
        {screen ? (
          <View style={{ backgroundColor: PX.navy, borderColor: PX.ink, borderWidth: 2, flexGrow: 1, padding: 12 }}>
            {children}
          </View>
        ) : (
          children
        )}
      </View>
    </PixelBevel>
  )
}
