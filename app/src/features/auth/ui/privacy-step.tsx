import type { Preset, Profile } from '@tailseek/sdk'
import { View } from 'react-native'

import { OnboardIcon, type OnboardIconName, OnboardLabel, OnboardTitle } from '@/features/auth/ui/onboard-parts'
import { ellipsify } from '@/features/core/util/ellipsify'
import { TsAvatar } from '@/features/ui/ui/ts-avatar'
import { TsIcon } from '@/features/ui/ui/ts-icon'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsSeal } from '@/features/ui/ui/ts-seal'
import { TsTag } from '@/features/ui/ui/ts-tag'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapSelection } from '@/features/ui/util/haptics'
import { TS, TS_CARD_SHADOW } from '@/features/ui/util/ts-colors'

export const PRESET_NAMES: Record<Preset, string> = { ghost: 'Ghost', open: 'Open', social: 'Social' }

const CHOICES: { icon: OnboardIconName; line: string; preset: Preset }[] = [
  { icon: 'eyeOff', line: 'Counted in totals only.', preset: 'ghost' },
  { icon: 'people', line: 'Tokens and tiers. Waves on.', preset: 'social' },
  { icon: 'globe', line: 'Tokens, .skr name, meet point.', preset: 'open' },
]

/** How many token symbols the preview shows before "+N". */
const MAX_SHOWN = 5

/**
 * What people in a room see of you under a preset, from your own wallet and picks.
 * ponytail: it follows the preset's default switches; read `profile.toggles` here when Customize ships.
 */
function Preview({ preset, profile, shown }: { preset: Preset; profile: Profile; shown: readonly string[] }) {
  const ghost = preset === 'ghost'
  const open = preset === 'open'
  return (
    <View
      style={{
        backgroundColor: TS.surface,
        borderColor: TS.line,
        borderRadius: 16,
        borderWidth: 1,
        boxShadow: TS_CARD_SHADOW,
        gap: 12,
        padding: 14,
      }}
    >
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
        {ghost ? (
          <View
            style={{
              alignItems: 'center',
              backgroundColor: TS.fill,
              borderRadius: 20,
              height: 40,
              justifyContent: 'center',
              width: 40,
            }}
          >
            <OnboardIcon color={TS.text3} name="eyeOff" size={20} />
          </View>
        ) : (
          <TsAvatar address={profile.address} />
        )}
        <View style={{ flex: 1 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4 }}>
            <TsText numberOfLines={1} style={{ flexShrink: 1 }} variant="rowTitle">
              {ghost ? 'Nobody sees you' : open ? (profile.skrName ?? ellipsify(profile.address, 4)) : 'Name hidden'}
            </TsText>
            {open && profile.verified ? <TsSeal /> : null}
          </View>
          <TsText variant="meta">
            {ghost ? 'You count in the room totals.' : 'Tiers and hold time, never amounts'}
          </TsText>
        </View>
      </View>
      {ghost ? null : (
        <>
          <View
            accessibilityLabel={shown.length > 0 ? `Tokens shown: ${shown.join(', ')}` : 'No tokens showing'}
            accessible
            style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}
          >
            {shown.length === 0 ? <TsText variant="meta">No tokens showing</TsText> : null}
            {shown.slice(0, MAX_SHOWN).map((symbol) => (
              <TsTag key={symbol} label={symbol} tone="neutral" />
            ))}
            {shown.length > MAX_SHOWN ? <TsTag label={`+${shown.length - MAX_SHOWN}`} tone="neutral" /> : null}
          </View>
          <TsText style={{ borderTopColor: TS.line, borderTopWidth: 1, paddingTop: 10 }} variant="meta">
            {open ? 'Waves on · .skr name and meet point show' : 'Waves on · name stays hidden'}
          </TsText>
        </>
      )}
    </View>
  )
}

type PrivacyStepProps = {
  disabled?: boolean
  onChange: (preset: Preset) => void
  preset: Preset
  profile: Profile
  /** Symbols of the tokens that are switched on in the bag step. */
  shown: readonly string[]
}

/** The last step: Ghost, Social or Open as three large rows, with a live preview of what the room sees. */
export function PrivacyStep({ disabled, onChange, preset, profile, shown }: PrivacyStepProps) {
  return (
    <View>
      <OnboardTitle sub="Change it any time from Me." title="Choose your privacy" />

      <View style={{ marginBottom: 8, marginTop: 20 }}>
        <OnboardLabel>People in the room see</OnboardLabel>
      </View>
      <Preview preset={preset} profile={profile} shown={shown} />

      <View accessibilityLabel="Privacy" accessibilityRole="radiogroup" style={{ gap: 8, marginTop: 24 }}>
        {CHOICES.map((c) => {
          const on = c.preset === preset
          return (
            <TsPressScale
              accessibilityLabel={`${PRESET_NAMES[c.preset]}. ${c.line}`}
              accessibilityRole="radio"
              accessibilityState={{ checked: on, disabled: !!disabled }}
              disabled={disabled}
              key={c.preset}
              onPress={() => {
                if (on) return
                tapSelection()
                onChange(c.preset)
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
                paddingHorizontal: 16,
                paddingVertical: 12,
              }}
            >
              <View
                style={{
                  alignItems: 'center',
                  backgroundColor: TS.fill,
                  borderRadius: 22,
                  height: 44,
                  justifyContent: 'center',
                  width: 44,
                }}
              >
                <OnboardIcon name={c.icon} />
              </View>
              <View style={{ flex: 1 }}>
                <TsText style={{ fontSize: 17, lineHeight: 22 }} variant="rowTitle">
                  {PRESET_NAMES[c.preset]}
                </TsText>
                <TsText variant="meta">{c.line}</TsText>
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

      <TsText className="text-center" style={{ marginTop: 14 }} variant="meta">
        We&apos;ll remember this choice.
      </TsText>
    </View>
  )
}
