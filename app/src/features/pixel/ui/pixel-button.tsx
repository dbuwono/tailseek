import type { ReactNode } from 'react'
import { Pressable, View } from 'react-native'

import { PIXEL_TONES, PX, type PixelToneName } from '@/features/pixel/util/pixel-colors'
import { PixelBevel } from '@/features/pixel/ui/pixel-bevel'
import { PixelText } from '@/features/pixel/ui/pixel-text'

type PixelButtonProps = {
  accessibilityLabel?: string
  disabled?: boolean
  icon?: ReactNode
  label: string
  /** Colour behind the button, for the notched corners. */
  notch?: string
  onPress?: () => void
  size?: 'md' | 'lg'
  tone?: PixelToneName
}

export function PixelButton({
  accessibilityLabel,
  disabled,
  icon,
  label,
  notch = PX.frame,
  onPress,
  size = 'md',
  tone = 'orange',
}: PixelButtonProps) {
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{ opacity: disabled ? 0.5 : 1 }}
    >
      {({ pressed }) => (
        <PixelBevel notch={notch} pressed={pressed} tone={PIXEL_TONES[tone]}>
          <View
            className="flex-row items-center justify-center gap-2 px-3"
            style={{ minHeight: size === 'lg' ? 40 : 30, transform: [{ translateY: pressed ? 1 : 0 }] }}
          >
            {icon}
            <PixelText className={size === 'lg' ? 'text-base' : undefined} variant="button">
              {label}
            </PixelText>
          </View>
        </PixelBevel>
      )}
    </Pressable>
  )
}
