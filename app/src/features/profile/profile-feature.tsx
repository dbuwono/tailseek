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
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'
import { ellipsify } from '@/features/core/util/ellipsify'

/** The Genesis Token mark beside the name: a white check on a blue pixel square. */
function VerifiedMark() {
  return (
    <View
      accessibilityLabel="Verified Seeker"
      accessible
      style={{ alignItems: 'center', backgroundColor: PX.blue, height: 22, justifyContent: 'center', width: 22 }}
    >
      <PixelIcon color={PX.white} name="check" />
    </View>
  )
}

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
        contentContainerStyle={{ paddingBottom: 24, paddingTop: 24 }}
        style={{ marginTop: insets.top }}
      >
        <View className="flex-row items-center gap-4">
          <View
            accessibilityLabel="Your avatar"
            accessibilityRole="image"
            accessible
            style={{ filter: `drop-shadow(0 0 10px ${PX.orange}99)` }}
          >
            <SvgXml height={72} width={72} xml={avatarSvg(profile.address)} />
          </View>
          <View className="flex-1 gap-1">
            <View className="flex-row items-center gap-2">
              <PixelText numberOfLines={1} style={{ flexShrink: 1 }} variant="title">
                {profile.skrName ?? ellipsify(profile.address, 4)}
              </PixelText>
              {profile.verified ? <VerifiedMark /> : null}
            </View>
            <PixelText variant="small">
              {profile.skrName ? ellipsify(profile.address, 4) : profile.verified ? 'Seeker verified' : 'Not verified'}
            </PixelText>
          </View>
          <Pressable
            accessibilityLabel="Settings"
            accessibilityRole="button"
            hitSlop={12}
            onPress={() => router.push('/me/settings')}
            style={{ alignSelf: 'flex-start' }}
          >
            <PixelIcon color={PX.dim} name="gear" />
          </Pressable>
        </View>

        <PixelPanel>
          <View className="flex-row items-center gap-3 p-3">
            <View className="flex-1 gap-1">
              <PixelText variant="label">{`PRIVACY · ${profile.preset.toUpperCase()}`}</PixelText>
              <PixelText variant="small">
                {`${PRESET_LINES[profile.preset]} ${hidden === 0 ? 'No tokens hidden.' : `${hidden} ${hidden === 1 ? 'token' : 'tokens'} hidden.`}`}
              </PixelText>
            </View>
            <PixelButton
              accessibilityLabel="Edit privacy and tokens"
              label="EDIT"
              onPress={() => setSession({ ...session, pickerDone: false })}
              size="sm"
              variant="secondary"
            />
          </View>
        </PixelPanel>

        <MyCard />
      </ScrollView>
    </NightSky>
  )
}
