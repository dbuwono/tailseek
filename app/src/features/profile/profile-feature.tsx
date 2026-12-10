import { useQuery } from '@tanstack/react-query'
import { avatarSvg, type MeResponse, type Profile } from '@tailseek/sdk'
import { useRouter } from 'expo-router'
import { useEffect } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { SvgXml } from 'react-native-svg'

import { useSession } from '@/features/auth/data-access/session-provider'
import { MyCard } from '@/features/card/ui/my-card'
import { NightSky } from '@/features/pixel/ui/night-sky'
import { PixelIcon } from '@/features/pixel/ui/pixel-art'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelChip } from '@/features/pixel/ui/pixel-chip'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'
import { ellipsify } from '@/features/core/util/ellipsify'

const PRESET_LINES: Record<Profile['preset'], string> = {
  ghost: 'Counted in totals only.',
  open: 'Tokens, .skr name, meet point.',
  social: 'Tokens and tiers.',
}

/** The Me tab: who you are, what you share and My card. Sign out and delete live in Settings, behind the gear. */
export function ProfileFeature() {
  const { authFetch, session, setSession } = useSession()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  // The server reads the Genesis Token and .skr name again on /me after an hour; this carries them into the session.
  const me = useQuery({
    enabled: !!session,
    queryFn: () => authFetch<MeResponse>('/me'),
    queryKey: ['me', session?.address],
    retry: false,
  })
  const fresh = me.data?.profile
  useEffect(() => {
    if (!session || !fresh) return
    const { profile: old } = session
    if (fresh.verified !== old.verified || fresh.skrName !== old.skrName)
      setSession({ ...session, profile: { ...old, skrName: fresh.skrName, verified: fresh.verified } })
  }, [fresh, session, setSession])
  if (!session) return null
  const { profile } = session
  const hidden = profile.hiddenTokens.length

  return (
    <NightSky>
      <ScrollView
        contentContainerClassName="gap-5 px-4"
        contentContainerStyle={{ paddingBottom: 24, paddingTop: 32 }}
        style={{ marginTop: insets.top }}
      >
        <View className="items-center gap-3">
          <Pressable
            accessibilityLabel="Settings"
            accessibilityRole="button"
            hitSlop={12}
            onPress={() => router.push('/me/settings')}
            style={{ position: 'absolute', right: 0, top: -16 }}
          >
            <PixelIcon color={PX.dim} name="gear" />
          </Pressable>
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
      </ScrollView>
    </NightSky>
  )
}
