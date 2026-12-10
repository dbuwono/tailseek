import type { Profile } from '@tailseek/sdk'
import { View } from 'react-native'

import { OnboardLabel, OnboardTitle } from '@/features/auth/ui/onboard-parts'
import { ellipsify } from '@/features/core/util/ellipsify'
import { TsAvatar } from '@/features/ui/ui/ts-avatar'
import { TsIcon } from '@/features/ui/ui/ts-icon'
import { TsSeal } from '@/features/ui/ui/ts-seal'
import { TsText } from '@/features/ui/ui/ts-text'
import { TS, TS_CARD_SHADOW } from '@/features/ui/util/ts-colors'

const BOX = {
  backgroundColor: TS.surface,
  borderColor: TS.line,
  borderRadius: 16,
  borderWidth: 1,
  boxShadow: TS_CARD_SHADOW,
  paddingHorizontal: 16,
} as const

function Check({
  first,
  label,
  ok = true,
  value,
  valueColor,
}: {
  first?: boolean
  label: string
  ok?: boolean
  value: string
  valueColor?: string
}) {
  return (
    <View
      accessibilityLabel={`${label}: ${value}`}
      accessible
      style={{
        alignItems: 'center',
        borderTopColor: TS.line,
        borderTopWidth: first ? 0 : 1,
        flexDirection: 'row',
        gap: 10,
        minHeight: 56,
      }}
    >
      <TsIcon color={ok ? TS.up : TS.text3} name={ok ? 'check' : 'close'} size={20} strokeWidth={2} />
      <TsText style={{ flex: 1, lineHeight: 20 }}>{label}</TsText>
      <TsText className="font-inter-medium" style={{ color: valueColor ?? TS.text2, lineHeight: 20 }}>
        {value}
      </TsText>
    </View>
  )
}

/**
 * The Seeker check, right after sign-in: whether the wallet holds a Seeker Genesis Token (the server read it at
 * sign-in), and how the person shows up to others. Nothing to choose here.
 */
export function SeekerStep({ profile }: { profile: Profile }) {
  const { address, skrName, verified } = profile
  return (
    <View>
      {verified ? <TsSeal size={56} /> : null}
      <View style={{ marginTop: verified ? 20 : 0 }}>
        <OnboardTitle
          sub={
            verified
              ? 'Your Seeker Genesis Token is in this wallet. The blue seal sits next to your name.'
              : 'No Seeker Genesis Token in this wallet. You can still join rooms and meet people; only hosting a public room needs one.'
          }
          title={verified ? 'Verified Seeker' : 'No Seeker token'}
        />
      </View>

      <View style={[BOX, { marginTop: 24 }]}>
        <Check first label="Wallet connected" value={ellipsify(address, 4)} />
        <Check label="Message signed" value="Free" />
        <Check
          label="Seeker Genesis Token"
          ok={verified}
          value={verified ? 'Found' : 'Not found'}
          valueColor={verified ? TS.up : undefined}
        />
      </View>

      <View style={{ marginBottom: 10, marginTop: 24 }}>
        <OnboardLabel>How you appear</OnboardLabel>
      </View>
      <View style={[BOX, { alignItems: 'center', flexDirection: 'row', gap: 12, paddingVertical: 14 }]}>
        <TsAvatar address={address} />
        <View style={{ flex: 1 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4 }}>
            <TsText className="font-inter-semibold" numberOfLines={1} style={{ flexShrink: 1, lineHeight: 20 }}>
              {skrName ?? ellipsify(address, 4)}
            </TsText>
            {verified ? <TsSeal /> : null}
          </View>
          <TsText variant="meta">
            {skrName ? 'Your .skr name. Shows in Open mode only.' : 'No .skr name on this wallet.'}
          </TsText>
        </View>
      </View>
    </View>
  )
}
