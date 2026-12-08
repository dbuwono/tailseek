import { View } from 'react-native'

import { PIXEL_TONES, PX } from '@/features/pixel/util/pixel-colors'
import { PixelBevel } from '@/features/pixel/ui/pixel-bevel'
import { PixelLogo } from '@/features/pixel/ui/pixel-logo'
import { PixelText } from '@/features/pixel/ui/pixel-text'

/** The orange toast Tali speaks in, for the one thing the screen wants you to know now. */
export function PixelCallout({ notch = PX.navy, text }: { notch?: string; text: string }) {
  return (
    <PixelBevel notch={notch} tone={PIXEL_TONES.orange}>
      <View accessibilityLiveRegion="polite" className="flex-row items-center gap-3 px-3 py-2">
        <PixelLogo size={32} />
        <PixelText className="flex-1 leading-5" variant="button">
          {text}
        </PixelText>
      </View>
    </PixelBevel>
  )
}
