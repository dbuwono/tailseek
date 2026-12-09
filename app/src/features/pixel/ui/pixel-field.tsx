import { useState } from 'react'
import { TextInput, type TextInputProps, View } from 'react-native'

import { PixelIcon } from '@/features/pixel/ui/pixel-art'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import type { PixelIconName } from '@/features/pixel/util/pixel-art'
import { PX } from '@/features/pixel/util/pixel-colors'

type PixelFieldProps = TextInputProps & {
  error?: string
  icon?: PixelIconName
  label?: string
}

/** A text field on a sunk panel. Focus lights the edge amber; an error turns it coral and shows the message below. */
export function PixelField({ error, icon, label, onBlur, onFocus, ...input }: PixelFieldProps) {
  const [focused, setFocused] = useState(false)
  const edge = error ? PX.coral : focused ? PX.amber : PX.edge
  return (
    <View className="gap-2">
      {label ? <PixelText variant="label">{label}</PixelText> : null}
      <PixelPanel edge={edge} fill={PX.sunk} glow={focused && !error ? PX.emberGlow : undefined}>
        <View className="h-[38px] flex-row items-center gap-2 px-3">
          {icon ? <PixelIcon color={focused ? PX.amber : PX.dim} name={icon} /> : null}
          <TextInput
            accessibilityLabel={label ?? input.placeholder}
            className="flex-1 font-body text-[15px] text-px-cream"
            cursorColor={PX.amber}
            onBlur={(e) => {
              setFocused(false)
              onBlur?.(e)
            }}
            onFocus={(e) => {
              setFocused(true)
              onFocus?.(e)
            }}
            placeholderTextColor={PX.dim}
            selectionColor={PX.amber}
            {...input}
          />
        </View>
      </PixelPanel>
      {error ? (
        <PixelText accessibilityLiveRegion="polite" style={{ color: PX.coral }} variant="small">
          {error}
        </PixelText>
      ) : null}
    </View>
  )
}
