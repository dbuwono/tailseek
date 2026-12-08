import { View } from 'react-native'

import { PixelIcon, TaliIcon } from '@/features/pixel/ui/pixel-art'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import type { PixelIconName } from '@/features/pixel/util/pixel-art'
import { PX } from '@/features/pixel/util/pixel-colors'

const TONES: Record<'danger' | 'info' | 'success', { color: string; icon: PixelIconName }> = {
  danger: { color: PX.coral, icon: 'close' },
  info: { color: PX.gold, icon: 'wave' },
  success: { color: PX.green, icon: 'check' },
}

/** A short event: met, waved, can't join. The top edge carries the tone. */
export function PixelToast({ text, title, tone = 'info' }: { text: string; title: string; tone?: keyof typeof TONES }) {
  const t = TONES[tone]
  return (
    <PixelPanel accent={t.color}>
      <View accessibilityLiveRegion="polite" className="flex-row items-center gap-3 px-3 py-2.5">
        <PixelIcon color={t.color} name={t.icon} />
        <View className="flex-1 gap-1">
          <PixelText style={{ color: t.color }} variant="label">
            {title}
          </PixelText>
          <PixelText className="text-sm">{text}</PixelText>
        </View>
      </View>
    </PixelPanel>
  )
}

/** Tali speaks: the one thing the screen wants you to know now. */
export function TaliSays({ text }: { text: string }) {
  return (
    <PixelPanel>
      <View accessibilityLiveRegion="polite" className="flex-row items-center gap-3 px-3 py-2.5">
        <View style={{ filter: `drop-shadow(0 0 6px ${PX.orange}88)` }}>
          <TaliIcon size={44} />
        </View>
        <PixelText className="flex-1 leading-[18px]" style={{ color: PX.cream }} variant="label">
          {text}
        </PixelText>
      </View>
    </PixelPanel>
  )
}
