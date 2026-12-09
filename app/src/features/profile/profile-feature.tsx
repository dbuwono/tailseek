import { avatarSvg, LEGAL_PATHS, type MeResponse, type Profile } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Linking, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { SvgXml } from 'react-native-svg'

import { API_URL } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'
import { NightSky } from '@/features/pixel/ui/night-sky'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelChip } from '@/features/pixel/ui/pixel-chip'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'
import { DeleteAccount } from '@/features/safety/ui/delete-account'
import { ellipsify } from '@/features/wallet/util/ellipsify'

const POLL_MS = 10_000

const PRESET_LINES: Record<Profile['preset'], string> = {
  ghost: 'Preset: Ghost — you count only in room totals.',
  open: 'Open — Social plus your .skr name and meet point.',
  social: 'Social — your shown tokens and tiers.',
}

/** The Me tab: who you are, what you share, a slot for My card, and the way out. */
export function ProfileFeature() {
  const { authFetch, session, setSession, signOut } = useSession()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const [signingOut, setSigningOut] = useState(false)
  const me = useQuery({
    enabled: !!session,
    queryFn: () => authFetch<MeResponse>('/me'),
    queryKey: ['me', session?.address],
    refetchInterval: (q) => (q.state.data?.metricsStatus === 'pending' ? POLL_MS : false),
    retry: false,
  })

  if (!session) return null
  const { profile } = session
  const hidden = profile.hiddenTokens.length
  const ready = me.data && me.data.metricsStatus !== 'pending'

  return (
    <NightSky>
      <ScrollView
        contentContainerClassName="gap-5 px-4"
        contentContainerStyle={{ paddingBottom: insets.bottom + 16, paddingTop: insets.top + 32 }}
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
              {hidden === 1
                ? '1 token hidden from everyone.'
                : hidden > 1
                  ? `${hidden} tokens hidden from everyone.`
                  : 'No tokens hidden.'}{' '}
              Stablecoins never show.
            </PixelText>
            <PixelButton
              label="EDIT TOKENS"
              onPress={() => setSession({ ...session, pickerDone: false })}
              variant="secondary"
            />
          </View>
        </PixelPanel>

        <PixelPanel>
          <View className="gap-3 p-3">
            <PixelText variant="label">MY CARD</PixelText>
            <PixelText>
              {ready ? 'Your card is on its way.' : 'Reading your wallet. Tiers and Narrative DNA show up here.'}
            </PixelText>
          </View>
        </PixelPanel>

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
            size="lg"
            variant="danger"
          />
          <PixelText className="text-center" variant="small">
            Disconnects the wallet from Irbis. Signing back in takes one signature.
          </PixelText>
          <DeleteAccount />
          <View className="flex-row justify-center gap-2">
            <PixelButton
              label="PRIVACY POLICY"
              onPress={() => void Linking.openURL(`${API_URL}${LEGAL_PATHS.privacy}`).catch(() => undefined)}
              variant="ghost"
            />
            <PixelButton
              label="TERMS"
              onPress={() => void Linking.openURL(`${API_URL}${LEGAL_PATHS.terms}`).catch(() => undefined)}
              variant="ghost"
            />
          </View>
        </View>
      </ScrollView>
    </NightSky>
  )
}
