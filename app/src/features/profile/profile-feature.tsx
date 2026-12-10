import { useQuery } from '@tanstack/react-query'
import type { MeResponse, Profile } from '@tailseek/sdk'
import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { RefreshControl, ScrollView, View } from 'react-native'
import Animated, { FadeIn } from 'react-native-reanimated'

import { useSession } from '@/features/auth/data-access/session-provider'
import { useMyCard } from '@/features/card/data-access/use-my-card'
import { useRefreshWallet } from '@/features/card/data-access/use-refresh-wallet'
import { Badges } from '@/features/card/ui/card-details'
import { MeShareCard, meLogoCount, meShareSummary } from '@/features/card/ui/me-share-card'
import { MyCard } from '@/features/card/ui/my-card'
import { ShareSheet } from '@/features/card/ui/share-sheet'
import { isEmptyCard } from '@/features/card/util/card-view'
import { shareMessage } from '@/features/card/util/share-message'
import { cardShareText } from '@/features/card/util/share-text'
import { ellipsify } from '@/features/core/util/ellipsify'
import { DmMessagesCard } from '@/features/dm/ui/dm-messages-card'
import { useNetwork } from '@/features/network/data-access/use-network'
import { NetworkPanel } from '@/features/network/ui/network-panel'
import { CoverButton, ProfileHeader, useStatusScrim } from '@/features/profile/ui/profile-header'
import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'
import { TsButton } from '@/features/ui/ui/ts-button'
import { TsCard } from '@/features/ui/ui/ts-card'
import { TsCoingeckoAttribution } from '@/features/ui/ui/ts-coingecko-attribution'
import { TsIconExtra } from '@/features/ui/ui/ts-icon-extra'
import { TsScreen } from '@/features/ui/ui/ts-screen'
import { TsSectionHeader } from '@/features/ui/ui/ts-section-header'
import { TsText } from '@/features/ui/ui/ts-text'
import { TsToast } from '@/features/ui/ui/ts-toast'
import { tapLight } from '@/features/ui/util/haptics'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

const PRESET_LINES: Record<Profile['preset'], string> = {
  ghost: 'Counted in totals only.',
  open: 'Tokens, .skr name, meet point.',
  social: 'Tokens and tiers.',
}

const capital = (s: string) => s[0].toUpperCase() + s.slice(1)

/**
 * The Me tab: who you are, your messages, what you share, your card, your network and your badges. Share card sends the card as an
 * image. Sign out and delete live in Settings, behind the gear.
 */
export function ProfileFeature() {
  const { authFetch, session, setSession } = useSession()
  const router = useRouter()
  const tabBarSpace = useTabBarSpace()
  const card = useMyCard()
  const wallet = useRefreshWallet()
  const network = useNetwork().data
  const [sharing, setSharing] = useState(false)
  const { scrim, ...scroll } = useStatusScrim()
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
  const shown = card.data && !isEmptyCard(card.data) ? card.data : null
  const people = network?.people
  const handshakes = people?.reduce((n, p) => n + p.handshakes.length, 0) ?? 0

  return (
    <TsScreen bottom={false} top={false}>
      <ScrollView
        {...scroll}
        contentContainerStyle={{ paddingBottom: tabBarSpace }}
        refreshControl={
          <RefreshControl
            colors={[TS.accent]}
            onRefresh={wallet.refresh}
            progressBackgroundColor={TS.surface}
            refreshing={wallet.refreshing}
            tintColor={TS.accent}
          />
        }
      >
        <ProfileHeader
          address={profile.address}
          aside={
            shown && shown.holdings.length > 0 ? (
              <TsButton
                accessibilityLabel="Share my card"
                label="Share card"
                onPress={() => {
                  tapLight()
                  // The image shows the network size; until that has loaded, the share is the text.
                  if (network) setSharing(true)
                  else void shareMessage(cardShareText(shown))
                }}
                small
              />
            ) : null
          }
          avatarLabel="Your avatar"
          name={profile.skrName ?? ellipsify(profile.address, 4)}
          right={
            <CoverButton accessibilityLabel="Settings" onPress={() => router.push('/me/settings')}>
              <TsIconExtra name="gear" size={18} />
            </CoverButton>
          }
          stats={
            people
              ? [
                  { label: people.length === 1 ? 'Connection' : 'Connections', value: people.length },
                  { label: handshakes === 1 ? 'handshake' : 'handshakes', value: handshakes },
                ]
              : []
          }
          subtitle={
            profile.skrName ? ellipsify(profile.address, 4) : profile.verified ? 'Seeker verified' : 'Not verified'
          }
          verified={profile.verified}
        />

        <DmMessagesCard />

        <TsCard style={{ marginHorizontal: TS_GUTTER, marginTop: 12, paddingHorizontal: 14 }}>
          <View
            style={{
              alignItems: 'center',
              backgroundColor: TS.accentSoft,
              borderRadius: 18,
              height: 36,
              justifyContent: 'center',
              width: 36,
            }}
          >
            <TsIconExtra color={TS.accent} name="eye" size={20} />
          </View>
          <View style={{ flex: 1 }}>
            <TsText variant="rowTitle">{`Privacy · ${capital(profile.preset)}`}</TsText>
            <TsText variant="meta">
              {`${PRESET_LINES[profile.preset]} ${hidden === 0 ? 'No tokens hidden.' : `${hidden} ${hidden === 1 ? 'token' : 'tokens'} hidden.`}`}
            </TsText>
          </View>
          <TsButton
            accessibilityLabel="Edit privacy and tokens"
            label="Edit"
            onPress={() => setSession({ ...session, pickerDone: false })}
            small
            variant="secondary"
          />
        </TsCard>

        <MyCard
          data={card.data}
          isError={card.isError}
          onRefresh={wallet.refresh}
          refetch={card.refetch}
          refreshing={wallet.refreshing}
        />

        <NetworkPanel />

        {shown && shown.badges.length > 0 ? (
          <Animated.View entering={FadeIn.duration(220)}>
            <TsSectionHeader title="Badges" />
            <Badges badges={shown.badges} />
          </Animated.View>
        ) : null}

        {shown ? (
          <View style={{ paddingTop: 8 }}>
            <TsCoingeckoAttribution />
          </View>
        ) : null}
      </ScrollView>
      {scrim}
      {wallet.toast ? <TsToast text={wallet.toast} title="Wallet" top={8} /> : null}
      {sharing && shown && people ? (
        <ShareSheet
          card={(onLogo) => <MeShareCard card={shown} connections={people.length} onLogo={onLogo} profile={profile} />}
          fallbackText={cardShareText(shown)}
          logoCount={meLogoCount(shown)}
          onClose={() => setSharing(false)}
          summary={meShareSummary(shown, profile, people.length)}
        />
      ) : null}
    </TsScreen>
  )
}
