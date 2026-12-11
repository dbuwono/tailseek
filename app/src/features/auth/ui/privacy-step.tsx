import type { Preset, Profile } from '@tailseek/sdk'
import { View } from 'react-native'

import { OnboardLabel, OnboardTitle } from '@/features/auth/ui/onboard-parts'
import { ellipsify } from '@/features/core/util/ellipsify'
import { TokenPill, type TokenPillItem } from '@/features/holdings/ui/shared-tokens'
import { PresetChooser } from '@/features/ui/ui/preset-chooser'
import { PresetIcon } from '@/features/ui/ui/preset-icon'
import { TsAvatar } from '@/features/ui/ui/ts-avatar'
import { TsSeal } from '@/features/ui/ui/ts-seal'
import { TsText } from '@/features/ui/ui/ts-text'
import { TS, TS_CARD_SHADOW } from '@/features/ui/util/ts-colors'

/** How many tokens the preview shows before "+N". */
const MAX_SHOWN = 3

/** What people in a room see of you under a preset, from your own wallet and picks. */
function Preview({ preset, profile, shown }: { preset: Preset; profile: Profile; shown: readonly TokenPillItem[] }) {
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
        {ghost ? <PresetIcon preset="ghost" tile={40} /> : <TsAvatar address={profile.address} />}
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
            accessibilityLabel={
              shown.length > 0 ? `Tokens shown: ${shown.map((t) => t.symbol).join(', ')}` : 'No tokens showing'
            }
            accessible
            style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}
          >
            {shown.length === 0 ? <TsText variant="meta">No tokens showing</TsText> : null}
            {shown.slice(0, MAX_SHOWN).map((t, i) => (
              <TokenPill fill={TS.fill} item={t} key={i} />
            ))}
            {shown.length > MAX_SHOWN ? <TokenPill fill={TS.fill} label={`+${shown.length - MAX_SHOWN}`} /> : null}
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
  /** The tokens that are switched on in the bag step. */
  shown: readonly TokenPillItem[]
}

/** The last step: a live preview of what the room sees, over the three presets. */
export function PrivacyStep({ disabled, onChange, preset, profile, shown }: PrivacyStepProps) {
  return (
    <View>
      <OnboardTitle sub="Change it any time from Me." title="Choose your privacy" />

      <View style={{ marginBottom: 8, marginTop: 20 }}>
        <OnboardLabel>People in the room see</OnboardLabel>
      </View>
      <Preview preset={preset} profile={profile} shown={shown} />

      <View style={{ marginTop: 24 }}>
        <PresetChooser disabled={disabled} onChange={onChange} preset={preset} />
      </View>

      <TsText className="text-center" style={{ marginTop: 14 }} variant="meta">
        We&apos;ll remember this choice.
      </TsText>
    </View>
  )
}
