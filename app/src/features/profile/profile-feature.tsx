import { avatarSvg, LEGAL_PATHS, type Profile } from '@tailseek/sdk'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Linking, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { SvgXml } from 'react-native-svg'

import { API_URL } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'
import { MyCard } from '@/features/card/ui/my-card'
import { NightSky } from '@/features/pixel/ui/night-sky'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelChip } from '@/features/pixel/ui/pixel-chip'
import { PixelLink } from '@/features/pixel/ui/pixel-link'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'
import { DeleteAccount } from '@/features/safety/ui/delete-account'
import { ellipsify } from '@/features/wallet/util/ellipsify'

const PRESET_LINES: Record<Profile['preset'], string> = {
  ghost: 'Counted in totals only.',
  open: 'Tokens, .skr name, meet point.',
  social: 'Tokens and tiers.',
}

/** The Me tab: who you are, what you share, a slot for My card, and the way out. */
export function ProfileFeature() {
  const { session, setSession, signOut } = useSession()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const [signingOut, setSigningOut] = useState(false)
  if (!session) return null
  const { profile } = session
  const hidden = profile.hiddenTokens.length

  return (
    <NightSky>
      <ScrollView
        contentContainerClassName="gap-5 px-4"
        contentContainerStyle={{ paddingBottom: 16, paddingTop: insets.top + 32 }}
      >
        <View className="items-center gap-3">
          <View
            accessibilityLabel="Your avatar"
            accessibilityRole="image"
            accessible
            style={{ filter: `drop-shadow(0 0 14px ${PX.orange}99)` }}
          >
            <SvgXml height={112} width={112} xml={avatarSvg(profile.address)} />
          </View>
          <PixelText className="text-center text-xl" variant="title">
            {profile.skrName ?? ellipsify(profile.address, 4)}
          </PixelText>
          <View className="flex-row gap-2">
            {profile.verified ? (
              <View accessibilityLabel="Verified" accessible>
                <PixelChip label="✓ VERIFIED" tone="check" />
              </View>
            ) : null}
            <PixelChip label={profile.preset.toUpperCase()} tone="violet" />
          </View>
          {profile.skrName ? <PixelText variant="small">{ellipsify(profile.address, 4)}</PixelText> : null}
        </View>

        <PixelPanel>
          <View className="gap-3 p-3">
            <PixelText variant="label">PRIVACY</PixelText>
            <PixelText>{PRESET_LINES[profile.preset]}</PixelText>
            <PixelText>
              {hidden === 0 ? 'No tokens hidden.' : `${hidden} ${hidden === 1 ? 'token' : 'tokens'} hidden.`}
            </PixelText>
            <PixelButton
              label="EDIT TOKENS"
              onPress={() => setSession({ ...session, pickerDone: false })}
              variant="secondary"
            />
          </View>
        </PixelPanel>

        <MyCard />

        <View className="gap-2">
          {__DEV__ ? <PixelButton label="SETTINGS" onPress={() => router.push('/settings')} variant="ghost" /> : null}
          <PixelButton
            disabled={signingOut}
            label="SIGN OUT"
            onPress={() => {
              setSigningOut(true)
              void signOut()
                .catch(() => undefined)
                .finally(() => setSigningOut(false))
            }}
            variant="secondary"
          />
          <View className="flex-row justify-center gap-6">
            <PixelLink
              label="Privacy policy"
              onPress={() => void Linking.openURL(`${API_URL}${LEGAL_PATHS.privacy}`).catch(() => undefined)}
            />
            <PixelLink
              label="Terms"
              onPress={() => void Linking.openURL(`${API_URL}${LEGAL_PATHS.terms}`).catch(() => undefined)}
            />
          </View>
          <DeleteAccount />
        </View>
      </ScrollView>
      <View
        pointerEvents="none"
        style={{ backgroundColor: PX.night, height: insets.top, left: 0, position: 'absolute', right: 0, top: 0 }}
      />
    </NightSky>
  )
}
