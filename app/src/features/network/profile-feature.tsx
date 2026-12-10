import { avatarSvg, type NetworkHandshake, type ProfileView } from '@tailseek/sdk'
import * as Linking from 'expo-linking'
import { useLocalSearchParams } from 'expo-router'
import type { ReactNode } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { SvgXml } from 'react-native-svg'

import { ApiError } from '@/features/auth/data-access/api-fetch'
import { Badges, NarrativeDna } from '@/features/card/ui/card-details'
import { useBackOrHome } from '@/features/core/data-access/use-back-or-home'
import { ellipsify } from '@/features/core/util/ellipsify'
import { Holding } from '@/features/holdings/ui/holding'
import { SharedTokens } from '@/features/holdings/ui/shared-tokens'
import { symbolsOf } from '@/features/holdings/util/quote'
import { useOpenRecap } from '@/features/network/data-access/use-open-profile'
import { useProfile } from '@/features/network/data-access/use-profile'
import { shortDate } from '@/features/network/util/met-line'
import { CoingeckoAttribution } from '@/features/pixel/ui/coingecko-attribution'
import { NightSky } from '@/features/pixel/ui/night-sky'
import { VerifiedSeal } from '@/features/pixel/ui/pixel-art'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelHeader } from '@/features/pixel/ui/pixel-header'
import { PixelLink } from '@/features/pixel/ui/pixel-link'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'

/** "Solana Jakarta · 12 Dec"; the room name alone when the time does not parse. */
const roomLine = (roomName: string, at: string) => [roomName, shortDate(at)].filter(Boolean).join(' · ')

function Section({ children }: { children: ReactNode }) {
  return (
    <PixelPanel>
      <View className="gap-3 p-3">{children}</View>
    </PixelPanel>
  )
}

/** The room and date of an event or a handshake, underlined like a link. A tap opens the recap of the room. */
function RoomLink({ line, roomId }: { line: string; roomId: string }) {
  const openRecap = useOpenRecap()
  return (
    <Pressable
      accessibilityHint="Opens the recap"
      accessibilityLabel={line}
      accessibilityRole="button"
      onPress={() => openRecap(roomId)}
      style={{ flex: 1, justifyContent: 'center', minHeight: 44 }}
    >
      <PixelText numberOfLines={1} style={{ textDecorationLine: 'underline' }} variant="small">
        {line}
      </PixelText>
    </Pressable>
  )
}

/** One handshake with you: where and when, opening the recap. With your memo signature, a link opens the transaction. */
function HandshakeRow({ h }: { h: NetworkHandshake }) {
  return (
    <View className="flex-row items-center gap-3">
      <RoomLink line={roomLine(h.roomName, h.at)} roomId={h.roomId} />
      {h.signature ? (
        <PixelLink
          color={PX.gold}
          label="View on explorer"
          onPress={() => void Linking.openURL(`https://explorer.solana.com/tx/${h.signature}?cluster=devnet`)}
        />
      ) : null}
    </View>
  )
}

/** What only your network sees: the tokens you both hold, the card, the events and your handshakes. */
function NetworkSections({ profile }: { profile: ProfileView }) {
  const { card, events, handshakes, quotes, sharedTokens } = profile
  const shared = symbolsOf(sharedTokens, card?.holdings ?? [], quotes)
  const quoteOf = new Map(quotes.map((q) => [q.token, q]))
  const hasCard = !!card && card.holdings.length + card.narrativeDna.length + card.badges.length > 0
  return (
    <>
      {shared.length > 0 ? (
        <Section>
          <SharedTokens symbols={shared} />
        </Section>
      ) : null}
      {hasCard ? (
        <Section>
          <PixelText variant="label">CARD</PixelText>
          {card.holdings.map((h, i) => (
            <Holding h={h} key={h.token ?? i} quote={h.token ? quoteOf.get(h.token) : undefined} />
          ))}
          <NarrativeDna slices={card.narrativeDna} />
          <Badges badges={card.badges} />
          {card.holdings.length > 0 ? <CoingeckoAttribution /> : null}
        </Section>
      ) : null}
      {events.length > 0 ? (
        <Section>
          <PixelText variant="label">EVENTS</PixelText>
          {events.map((e) => (
            <View className="flex-row" key={e.roomId}>
              <RoomLink line={roomLine(e.roomName, e.at)} roomId={e.roomId} />
            </View>
          ))}
        </Section>
      ) : null}
      {handshakes.length > 0 ? (
        <Section>
          <PixelText variant="label">YOUR HANDSHAKES</PixelText>
          {handshakes.map((h, i) => (
            <HandshakeRow h={h} key={i} />
          ))}
        </Section>
      ) : null}
    </>
  )
}

/** The profile of another person. Your network sees the card; anyone else sees the header and one line. */
export function PersonProfileFeature() {
  const { address } = useLocalSearchParams<{ address: string }>()
  const back = useBackOrHome()
  const { data, error, refetch } = useProfile(address)
  const missing = error instanceof ApiError && error.code === 'not_found'
  const profile = missing ? undefined : data
  const name = profile ? (profile.skrName ?? ellipsify(profile.address, 4)) : ''

  return (
    <NightSky>
      <PixelHeader onBack={back} title="PROFILE" />
      <ScrollView contentContainerClassName="gap-5 px-4" contentContainerStyle={{ paddingBottom: 24 }}>
        {profile ? (
          <>
            <View className="flex-row items-center gap-4">
              <View accessibilityLabel={`Avatar of ${name}`} accessibilityRole="image" accessible>
                <SvgXml height={64} width={64} xml={avatarSvg(profile.address)} />
              </View>
              <View className="flex-1 gap-1">
                <View className="flex-row items-center gap-2">
                  <PixelText numberOfLines={1} style={{ flexShrink: 1, fontSize: 20, lineHeight: 26 }}>
                    {name}
                  </PixelText>
                  {profile.verified ? <VerifiedSeal /> : null}
                </View>
                <PixelText variant="small">
                  {`${profile.connections} ${profile.connections === 1 ? 'connection' : 'connections'}`}
                </PixelText>
              </View>
            </View>
            {profile.inNetwork ? (
              <NetworkSections profile={profile} />
            ) : (
              <PixelText variant="small">Shake hands to see more.</PixelText>
            )}
          </>
        ) : (
          <View accessibilityLiveRegion="polite" className="gap-3">
            <PixelText variant="small">
              {missing ? 'Profile not found.' : error ? "Profile didn't load." : 'Loading…'}
            </PixelText>
            {error && !missing ? (
              <PixelButton label="RETRY" onPress={() => void refetch()} variant="secondary" />
            ) : null}
          </View>
        )}
      </ScrollView>
    </NightSky>
  )
}
