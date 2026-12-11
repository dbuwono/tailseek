import type { NetworkHandshake, ProfileView } from '@tailseek/sdk'
import * as Linking from 'expo-linking'
import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import Animated, { FadeIn } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { ApiError } from '@/features/auth/data-access/api-fetch'
import { explorerUrl } from '@/features/cluster/data-access/cluster-store'
import { Badges, NarrativeDna } from '@/features/card/ui/card-details'
import { useBackOrHome } from '@/features/core/data-access/use-back-or-home'
import { ellipsify } from '@/features/core/util/ellipsify'
import { Holding } from '@/features/holdings/ui/holding'
import { symbolsOf } from '@/features/holdings/util/quote'
import { useOpenChat, useOpenRecap } from '@/features/network/data-access/use-open-profile'
import { useProfile } from '@/features/network/data-access/use-profile'
import { shortDate } from '@/features/network/util/met-line'
import { CoverButton, ProfileHeader, useStatusScrim } from '@/features/profile/ui/profile-header'
import { sharedTokensLabel } from '@/features/rooms/util/shared-tokens'
import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'
import { TsButton } from '@/features/ui/ui/ts-button'
import { TsCard } from '@/features/ui/ui/ts-card'
import { TsCoingeckoAttribution } from '@/features/ui/ui/ts-coingecko-attribution'
import { TsDivider } from '@/features/ui/ui/ts-divider'
import { TsHeader } from '@/features/ui/ui/ts-header'
import { TsIcon } from '@/features/ui/ui/ts-icon'
import { TsIconExtra } from '@/features/ui/ui/ts-icon-extra'
import { TsRoomPoster } from '@/features/ui/ui/ts-room-poster'
import { TsRow } from '@/features/ui/ui/ts-row'
import { TsScreen } from '@/features/ui/ui/ts-screen'
import { TsSectionHeader } from '@/features/ui/ui/ts-section-header'
import { TsBone, TsSkeleton, TsSkeletonRows } from '@/features/ui/ui/ts-skeleton'
import { TsState } from '@/features/ui/ui/ts-state'
import { TsText } from '@/features/ui/ui/ts-text'
import { TsTextTabs } from '@/features/ui/ui/ts-text-tabs'
import { TsTokenLogo } from '@/features/ui/ui/ts-token-logo'
import { tapLight } from '@/features/ui/util/haptics'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'
import { withoutDemoPrefix } from '@/features/ui/util/poster-look'

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

type Tab = 'card' | 'events' | 'handshakes'

/** The width kept for the Explorer link at the right of a handshake row. */
const EXPLORER_W = 64

/** A grey line for a tab with nothing in it. */
function Nothing({ text }: { text: string }) {
  return (
    <TsText className="text-ts-text-2" style={{ paddingHorizontal: TS_GUTTER, paddingTop: 20 }}>
      {text}
    </TsText>
  )
}

/** The tokens you both hold, as the one embedded card of the page: their logos, their symbols and the count. */
function YouBothHold({ profile }: { profile: ProfileView }) {
  const { card, quotes, sharedTokens } = profile
  const symbols = symbolsOf(sharedTokens, card?.holdings ?? [], quotes)
  if (symbols.length === 0) return null
  const label = sharedTokensLabel(symbols)
  const logos = sharedTokens.slice(0, 3).map((mint) => ({
    symbol: symbolsOf([mint], card?.holdings ?? [], quotes)[0],
    uri: quotes.find((q) => q.token === mint)?.imageUrl,
  }))
  return (
    <TsCard
      accessibilityLabel={label}
      accessible
      style={{ marginHorizontal: TS_GUTTER, marginTop: 16, paddingHorizontal: 14 }}
    >
      <View style={{ flexDirection: 'row' }}>
        {logos.map((logo, i) => (
          <View
            key={i}
            style={{ borderColor: TS.surface, borderRadius: 20, borderWidth: 2, marginLeft: i === 0 ? 0 : -10 }}
          >
            <TsTokenLogo size={32} {...logo} />
          </View>
        ))}
      </View>
      <View style={{ flex: 1 }}>
        <TsText variant="label">You both hold</TsText>
        <TsText numberOfLines={1} style={{ marginTop: 2 }} variant="rowTitle">
          {label.slice('You both hold '.length)}
        </TsText>
      </View>
      <TsText variant="meta">{count(symbols.length, 'token', 'tokens')}</TsText>
    </TsCard>
  )
}

/** The card as the person shows it now: holdings, Narrative DNA and badges. */
function CardTab({ profile }: { profile: ProfileView }) {
  const { card, quotes } = profile
  if (!card || card.holdings.length + card.narrativeDna.length + card.badges.length === 0)
    return <Nothing text="Nothing on the card yet." />
  return (
    <>
      <View style={{ paddingHorizontal: TS_GUTTER }}>
        {card.holdings.map((h, i) => (
          <View key={h.token ?? i}>
            {i > 0 ? <TsDivider /> : null}
            <Holding h={h} quote={h.token ? quotes.find((q) => q.token === h.token) : undefined} />
          </View>
        ))}
      </View>
      <NarrativeDna slices={card.narrativeDna} />
      {card.badges.length > 0 ? (
        <>
          <TsSectionHeader title="Badges" />
          <Badges badges={card.badges} />
        </>
      ) : null}
      {card.holdings.length > 0 ? (
        <View style={{ paddingTop: 8 }}>
          <TsCoingeckoAttribution />
        </View>
      ) : null}
    </>
  )
}

/** One room of an event or a handshake: its poster, name and date. A tap opens the recap of the room. */
function RoomRow({
  explorer,
  last,
  room,
}: {
  explorer?: string | null
  last: boolean
  room: Pick<NetworkHandshake, 'at' | 'roomId' | 'roomName'>
}) {
  const openRecap = useOpenRecap()
  return (
    <View>
      <TsRow
        accessibilityHint="Opens the recap"
        chevron={!explorer}
        last={last}
        leading={<TsRoomPoster name={room.roomName} roomId={room.roomId} size={44} />}
        onPress={() => openRecap(room.roomId)}
        subtitle={shortDate(room.at)}
        title={withoutDemoPrefix(room.roomName)}
        // Room for the link, which lies over the row as its sibling: inside the row a screen reader could not reach it.
        trailing={explorer ? <View style={{ width: EXPLORER_W }} /> : null}
      />
      {explorer ? (
        <Pressable
          accessibilityLabel="View on explorer"
          accessibilityRole="link"
          onPress={() => void Linking.openURL(explorerUrl(explorer))}
          style={({ pressed }) => ({
            alignItems: 'flex-end',
            bottom: 0,
            justifyContent: 'center',
            minHeight: 44,
            opacity: pressed ? 0.7 : 1,
            position: 'absolute',
            right: TS_GUTTER,
            top: 0,
            width: EXPLORER_W,
          })}
        >
          <TsText className="font-inter-medium" style={{ color: TS.accent, fontSize: 14, lineHeight: 20 }}>
            Explorer
          </TsText>
        </Pressable>
      ) : null}
    </View>
  )
}

/** What only your network sees: the tokens you both hold, then the card, the events and your handshakes as tabs. */
function NetworkSections({ profile }: { profile: ProfileView }) {
  const { events, handshakes } = profile
  const [tab, setTab] = useState<Tab>('card')
  return (
    <>
      <YouBothHold profile={profile} />
      <View style={{ marginTop: 12 }}>
        <TsTextTabs
          accessibilityLabel="Profile sections"
          onChange={setTab}
          options={[
            { label: 'Card', value: 'card' },
            { label: `Events ${events.length}`, value: 'events' },
            { label: `Handshakes ${handshakes.length}`, value: 'handshakes' },
          ]}
          value={tab}
        />
      </View>
      <Animated.View entering={FadeIn.duration(180)} key={tab}>
        {tab === 'card' ? <CardTab profile={profile} /> : null}
        {tab === 'events' ? (
          events.length > 0 ? (
            events.map((e, i) => <RoomRow key={e.roomId} last={i === events.length - 1} room={e} />)
          ) : (
            <Nothing text="No public events yet." />
          )
        ) : null}
        {tab === 'handshakes' ? (
          handshakes.length > 0 ? (
            handshakes.map((h, i) => (
              <RoomRow explorer={h.signature} key={i} last={i === handshakes.length - 1} room={h} />
            ))
          ) : (
            <Nothing text="No handshakes with you yet." />
          )
        ) : null}
      </Animated.View>
    </>
  )
}

/** The page while the profile loads: the cover band with the avatar on its edge, the name, the stats and the first rows. Back works. */
function ProfileSkeleton({ onBack }: { onBack: () => void }) {
  const insets = useSafeAreaInsets()
  const cover = insets.top + 116
  return (
    <View style={{ flex: 1 }}>
      <TsSkeleton label="Loading profile" style={{ flex: 1, overflow: 'hidden' }}>
        <TsBone height={cover} radius={0} />
        <View
          style={{
            alignItems: 'center',
            backgroundColor: TS.bg,
            borderRadius: 38,
            height: 76,
            justifyContent: 'center',
            left: TS_GUTTER,
            position: 'absolute',
            top: cover - 38,
            width: 76,
          }}
        >
          <TsBone size={68} />
        </View>
        <View style={{ paddingHorizontal: TS_GUTTER, paddingTop: 50 }}>
          <TsBone line={32} width="48%" />
          <View style={{ marginTop: 12 }}>
            <TsBone line={20} width="58%" />
          </View>
        </View>
        <View style={{ height: 28 }} />
        <TsSkeletonRows count={4} leading={44} />
      </TsSkeleton>
      <View style={{ left: TS_GUTTER, position: 'absolute', top: insets.top + 12 }}>
        <CoverButton accessibilityLabel="Back" onPress={onBack}>
          <TsIcon name="back" size={18} strokeWidth={2} />
        </CoverButton>
      </View>
    </View>
  )
}

/** The profile of another person. Your network sees the card; anyone else sees the header and one line. */
export function PersonProfileFeature() {
  const { address } = useLocalSearchParams<{ address: string }>()
  const back = useBackOrHome()
  const openChat = useOpenChat()
  const tabBarSpace = useTabBarSpace()
  const { data, error, refetch } = useProfile(address)
  const { scrim, ...scroll } = useStatusScrim()
  const missing = error instanceof ApiError && error.code === 'not_found'
  const profile = missing ? undefined : data

  if (!profile && !missing && !error) {
    return (
      <TsScreen bottom={false} top={false}>
        <ProfileSkeleton onBack={back} />
      </TsScreen>
    )
  }
  if (!profile) {
    return (
      <TsScreen>
        <TsHeader onBack={back} title="Profile" />
        {missing ? (
          <TsState kind="empty" text="Profile not found." />
        ) : (
          <TsState kind="error" onRetry={() => void refetch()} text="Profile didn't load." />
        )}
      </TsScreen>
    )
  }

  const name = profile.skrName ?? ellipsify(profile.address, 4)
  const { handshakes, inNetwork } = profile
  const firstMet = shortDate(handshakes[handshakes.length - 1]?.at ?? '')
  return (
    <TsScreen bottom={false} top={false}>
      <ScrollView {...scroll} contentContainerStyle={{ paddingBottom: tabBarSpace }}>
        <ProfileHeader
          address={profile.address}
          aside={
            inNetwork ? (
              <View
                style={{
                  alignItems: 'center',
                  backgroundColor: TS.fill,
                  borderRadius: 17,
                  flexDirection: 'row',
                  gap: 6,
                  height: 34,
                  paddingLeft: 10,
                  paddingRight: 14,
                }}
              >
                <TsIcon color={TS.accent} name="check" size={16} strokeWidth={2.25} />
                <TsText className="font-inter-medium" style={{ fontSize: 14, lineHeight: 20 }}>
                  In your network
                </TsText>
              </View>
            ) : null
          }
          avatarLabel={`Avatar of ${name}`}
          demo={profile.demo}
          left={
            <CoverButton accessibilityLabel="Back" onPress={back}>
              <TsIcon name="back" size={18} strokeWidth={2} />
            </CoverButton>
          }
          name={name}
          stats={[
            { label: profile.connections === 1 ? 'connection' : 'connections', value: profile.connections },
            ...(inNetwork
              ? [{ label: profile.events.length === 1 ? 'event' : 'events', value: profile.events.length }]
              : []),
          ]}
          subtitle={profile.skrName ? ellipsify(profile.address, 4) : null}
          verified={profile.verified}
        >
          {handshakes.length > 0 ? (
            <View style={{ alignItems: 'center', columnGap: 6, flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 }}>
              <TsIcon color={TS.text2} name="handshake" size={16} />
              <TsText className="text-ts-text-2" style={{ fontSize: 14, lineHeight: 20 }}>
                {`${count(handshakes.length, 'handshake', 'handshakes')} with you`}
              </TsText>
              {firstMet ? (
                <>
                  <View style={{ width: 8 }} />
                  <TsIconExtra color={TS.text2} name="calendar" size={16} />
                  <TsText className="text-ts-text-2" style={{ fontSize: 14, lineHeight: 20 }}>
                    {`Met ${firstMet}`}
                  </TsText>
                </>
              ) : null}
            </View>
          ) : null}
        </ProfileHeader>
        {inNetwork ? (
          <View style={{ paddingHorizontal: TS_GUTTER, paddingTop: 16 }}>
            <TsButton
              icon="chat"
              label="Message"
              onPress={() => {
                tapLight()
                openChat(profile.address)
              }}
            />
          </View>
        ) : null}
        {inNetwork ? <NetworkSections profile={profile} /> : <Nothing text="Shake hands to see more." />}
      </ScrollView>
      {scrim}
    </TsScreen>
  )
}
