import { useState } from 'react'
import { ScrollView, View } from 'react-native'

import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelCallout } from '@/features/pixel/ui/pixel-callout'
import { PixelFrame } from '@/features/pixel/ui/pixel-frame'
import { PixelLogo } from '@/features/pixel/ui/pixel-logo'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PixelTicker } from '@/features/pixel/ui/pixel-ticker'
import { PIXEL_TONES, type PixelToneName } from '@/features/pixel/util/pixel-colors'

const TONES = Object.keys(PIXEL_TONES).filter((t) => t !== 'frame') as PixelToneName[]

/** Every pixel component on one screen, to check the theme on a device. Not part of the product flow. */
export function PixelFeatureUiKit() {
  const [taps, setTaps] = useState(0)

  return (
    <ScrollView className="flex-1 bg-px-body" contentContainerClassName="gap-4 p-4">
      <View className="flex-row items-center gap-3">
        <PixelLogo size={48} />
        <View className="gap-1">
          <PixelText className="text-2xl" variant="title">
            TAILSEEK
          </PixelText>
          <PixelText variant="label">PIXEL UI KIT</PixelText>
        </View>
      </View>

      <PixelFrame screen>
        <View className="gap-3">
          <PixelText variant="title">SEEKER MEETUP JAKARTA</PixelText>
          <PixelText variant="label">TIER MIX</PixelText>
          <PixelText>Body text in Pixelify Sans. Tiers come from the wallet, never from money.</PixelText>
          <PixelText variant="led">+2.4% TODAY</PixelText>
          <PixelCallout text="SIGNAL: 3 BONK HOLDERS WITHIN 30 M" />
        </View>
      </PixelFrame>

      <PixelFrame>
        <View className="gap-3">
          {TONES.map((tone) => (
            <PixelButton
              key={tone}
              label={`${tone.toUpperCase()} BUTTON`}
              onPress={() => setTaps((n) => n + 1)}
              tone={tone}
            />
          ))}
          <PixelButton label={`TAPPED ${taps}`} size="lg" tone="orange" />
          <PixelButton disabled label="DISABLED" tone="slate" />
        </View>
      </PixelFrame>

      <PixelTicker text="ANDI.SKR WAVED AT YOU ■ ROOM BAG +2.4% TODAY ■ QUEST: MEET A DIAMOND HAND" />
    </ScrollView>
  )
}
