import type { ReactNode } from 'react'
import { Pressable, View } from 'react-native'

import { TsText } from '@/features/ui/ui/ts-text'
import { TS, TS_CARD_SHADOW } from '@/features/ui/util/ts-colors'

type TsSwitchProps = {
  /** Draws the row as a white card with a hairline, for a setting that stands alone on a form (Create: Public room). */
  boxed?: boolean
  disabled?: boolean
  label: string
  /** At the left: a token logo, an icon. */
  leading?: ReactNode
  onChange: (v: boolean) => void
  /** A grey line under the label that says what the switch does. */
  subtitle?: string
  value: boolean
}

/**
 * An on/off row: the label, an optional grey line, and a 50 × 30 dp switch at the right that is jade when on. The whole
 * row is the touch target. Same props as PixelToggle, plus the subtitle and the boxed look.
 */
export function TsSwitch({ boxed, disabled, label, leading, onChange, subtitle, value }: TsSwitchProps) {
  return (
    <Pressable
      accessibilityHint={subtitle}
      accessibilityLabel={label}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled: !!disabled }}
      disabled={disabled}
      onPress={() => onChange(!value)}
      style={[
        { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 44, opacity: disabled ? 0.4 : 1 },
        boxed && {
          backgroundColor: TS.surface,
          borderColor: TS.line,
          borderRadius: 16,
          borderWidth: 1,
          boxShadow: TS_CARD_SHADOW,
          minHeight: 68,
          paddingHorizontal: 16,
          paddingVertical: 12,
        },
      ]}
    >
      {leading}
      <View style={{ flex: 1 }}>
        <TsText variant="rowTitle">{label}</TsText>
        {subtitle ? <TsText variant="meta">{subtitle}</TsText> : null}
      </View>
      <View
        style={{
          alignItems: value ? 'flex-end' : 'flex-start',
          backgroundColor: value ? TS.accent : TS.fill2,
          borderRadius: 15,
          height: 30,
          padding: 2,
          width: 50,
        }}
      >
        <View
          style={{
            backgroundColor: TS.surface,
            borderRadius: 13,
            boxShadow: '0 1px 3px rgba(10,11,13,0.2)',
            height: 26,
            width: 26,
          }}
        />
      </View>
    </Pressable>
  )
}
