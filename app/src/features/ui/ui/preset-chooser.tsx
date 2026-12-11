import type { Preset } from '@tailseek/sdk'
import { View } from 'react-native'

import { PresetIcon } from '@/features/ui/ui/preset-icon'
import { TsIcon } from '@/features/ui/ui/ts-icon'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapSelection } from '@/features/ui/util/haptics'
import { TS, TS_CARD_SHADOW } from '@/features/ui/util/ts-colors'

export const PRESET_NAMES: Record<Preset, string> = { ghost: 'Ghost', open: 'Open', social: 'Social' }

/** The one wording of what each preset shows, here and on Me. */
export const PRESET_LINES: Record<Preset, string> = {
  ghost: 'Counted in totals only.',
  open: 'Tokens, .skr name, meet point.',
  social: 'Tokens and tiers. Waves on.',
}

const ORDER: Preset[] = ['ghost', 'social', 'open']

type PresetChooserProps = { disabled?: boolean; onChange: (preset: Preset) => void; preset: Preset }

/** Ghost, Social or Open as three large rows, the picked one with a black edge and a filled check, over the line that says the choice is kept. */
export function PresetChooser({ disabled, onChange, preset }: PresetChooserProps) {
  return (
    <View style={{ gap: 12 }}>
      <View accessibilityLabel="Privacy" accessibilityRole="radiogroup" style={{ gap: 8 }}>
        {ORDER.map((choice) => {
          const on = choice === preset
          return (
            <TsPressScale
              accessibilityLabel={`${PRESET_NAMES[choice]}. ${PRESET_LINES[choice]}`}
              accessibilityRole="radio"
              accessibilityState={{ checked: on, disabled: !!disabled }}
              disabled={disabled}
              key={choice}
              onPress={() => {
                if (on) return
                tapSelection()
                onChange(choice)
              }}
              style={{
                alignItems: 'center',
                backgroundColor: TS.surface,
                borderColor: on ? TS.text : TS.line,
                borderRadius: 16,
                borderWidth: 1.5,
                boxShadow: on ? TS_CARD_SHADOW : undefined,
                flexDirection: 'row',
                gap: 12,
                minHeight: 72,
                opacity: disabled ? 0.4 : 1,
                paddingHorizontal: 16,
                paddingVertical: 12,
              }}
            >
              <PresetIcon preset={choice} selected={on} size={24} tile={44} />
              <View style={{ flex: 1 }}>
                <TsText style={{ fontSize: 17, lineHeight: 22 }} variant="rowTitle">
                  {PRESET_NAMES[choice]}
                </TsText>
                <TsText variant="meta">{PRESET_LINES[choice]}</TsText>
              </View>
              <View
                style={{
                  alignItems: 'center',
                  backgroundColor: on ? TS.text : undefined,
                  borderColor: on ? TS.text : TS.text3,
                  borderRadius: 11,
                  borderWidth: 1.5,
                  height: 22,
                  justifyContent: 'center',
                  width: 22,
                }}
              >
                {on ? <TsIcon color={TS.surface} name="check" size={12} strokeWidth={3.5} /> : null}
              </View>
            </TsPressScale>
          )
        })}
      </View>
      <TsText variant="meta">We&apos;ll remember this choice.</TsText>
    </View>
  )
}
