import { avatarSvg, type RecapResponse } from '@tailseek/sdk'
import { useLocalSearchParams } from 'expo-router'
import { type ReactNode, useState } from 'react'
import { Image, Pressable, ScrollView, View } from 'react-native'
import { SvgXml } from 'react-native-svg'

import { ApiError } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'
import { ShareSheet } from '@/features/card/ui/share-sheet'
import { recapShareText } from '@/features/card/util/share-text'
import { useBackOrHome } from '@/features/core/data-access/use-back-or-home'
import { ellipsify } from '@/features/core/util/ellipsify'
import { quoteLabel, quoteTone } from '@/features/holdings/util/quote'
import { useOpenProfile } from '@/features/network/data-access/use-open-profile'
import { shortDate } from '@/features/network/util/met-line'
import { CoingeckoAttribution } from '@/features/pixel/ui/coingecko-attribution'
import { NightSky } from '@/features/pixel/ui/night-sky'
import { VerifiedSeal } from '@/features/pixel/ui/pixel-art'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelChip } from '@/features/pixel/ui/pixel-chip'
import { PixelHeader } from '@/features/pixel/ui/pixel-header'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'
import { RecapShareCard, recapLogoCount, recapShareSummary } from '@/features/recap/ui/recap-share-card'
import { useRecap } from '@/features/recap/data-access/use-recap'
import { formatDuration } from '@/features/recap/util/format-duration'
import { formatSignedPct } from '@/features/rooms/util/format-stat'

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function Section({ children, title }: { children: ReactNode; title: string }) {
  return (
    <PixelPanel>
      <View className="gap-3 p-3">
        <PixelText variant="label">{title}</PixelText>
        {children}
      </View>
    </PixelPanel>
  )
}

/** One of the three equal tiles. The value and the label shrink to stay on one line on a narrow phone. */
function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <PixelPanel style={{ flex: 1 }}>
      <View accessibilityLabel={`${label.toLowerCase()}: ${value}`} accessible className="gap-1 p-3">
        <PixelText adjustsFontSizeToFit numberOfLines={1} variant="number">
          {value}
        </PixelText>
        <PixelText adjustsFontSizeToFit numberOfLines={1} style={{ letterSpacing: 0 }} variant="label">
          {label}
        </PixelText>
      </View>
    </PixelPanel>
  )
}

const ROW = { minHeight: 44 }

type Person = { address: string; skrName?: string | null; verified?: boolean }

/** A person of the recap: avatar, name, seal and an optional second line. A tap opens the profile; you have none. */
function PersonRow({ line, person }: { line?: string; person: Person }) {
  const { session } = useSession()
  const openProfile = useOpenProfile()
  const name = person.skrName ?? ellipsify(person.address, 4)
  const row = (
    <>
      <SvgXml height={40} width={40} xml={avatarSvg(person.address)} />
      <View className="flex-1 gap-0.5">
        <View className="flex-row items-center gap-2">
          <PixelText numberOfLines={1} style={{ flexShrink: 1 }}>
            {name}
          </PixelText>
          {person.verified ? <VerifiedSeal /> : null}
        </View>
        {line ? (
          <PixelText numberOfLines={1} variant="small">
            {line}
          </PixelText>
        ) : null}
      </View>
    </>
  )
  const label = [`${name}${person.verified ? ', verified Seeker' : ''}`, line].filter(Boolean).join('. ')
  if (person.address === session?.address) {
    return (
      <View accessibilityLabel={`${label}. You`} accessible className="flex-row items-center gap-3" style={ROW}>
        {row}
      </View>
    )
  }
  return (
    <Pressable
      accessibilityHint="Opens the profile"
      accessibilityLabel={label}
      accessibilityRole="button"
      className="flex-row items-center gap-3"
      onPress={() => openProfile(person.address)}
      style={ROW}
    >
      {row}
    </Pressable>
  )
}

function TokenRow({ token }: { token: RecapResponse['topTokens'][number] }) {
  const price = token.quote ? quoteLabel(token.quote) : null
  return (
    <View className="flex-row items-center gap-2">
      {token.quote?.imageUrl ? (
        <Image
          accessibilityIgnoresInvertColors
          source={{ uri: token.quote.imageUrl }}
          style={{ height: 16, width: 16 }}
        />
      ) : null}
      <PixelText numberOfLines={1} style={{ flex: 1 }}>
        {token.symbol}
      </PixelText>
      <PixelText variant="small">{plural(token.holders, 'holder', 'holders')}</PixelText>
      {token.quote && price ? <PixelChip label={price} tone={quoteTone(token.quote.change24hPct)} /> : null}
    </View>
  )
}

function Recap({ recap }: { recap: RecapResponse }) {
  const { handshakes, peakMembers, room, roomPnlPct, topHandshaker, topTokens, you } = recap
  const date = [shortDate(room.createdAt), room.closedAt ? null : 'Open now'].filter(Boolean).join(' · ')
  const pnl = formatSignedPct(roomPnlPct, 1)
  const [sharing, setSharing] = useState(false)
  return (
    <>
      <View className="gap-1">
        <PixelText accessibilityRole="header" numberOfLines={2} style={{ fontSize: 20, lineHeight: 26 }}>
          {room.name}
        </PixelText>
        {date ? <PixelText variant="small">{date}</PixelText> : null}
      </View>
      <View className="flex-row gap-3">
        <StatTile label="DURATION" value={formatDuration(room.createdAt, room.closedAt)} />
        <StatTile label="PEOPLE" value={String(peakMembers)} />
        <StatTile label="HANDSHAKES" value={String(handshakes)} />
      </View>
      {topTokens.length > 0 ? (
        <Section title="TOP TOKENS">
          {topTokens.slice(0, 3).map((t) => (
            <TokenRow key={t.token} token={t} />
          ))}
          <CoingeckoAttribution />
        </Section>
      ) : null}
      {roomPnlPct !== null ? (
        <Section title="ROOM VS MARKET">
          <PixelText
            style={{ color: pnl.startsWith('+') ? PX.green : pnl.startsWith('-') ? PX.coral : PX.amber }}
            variant="number"
          >
            {pnl}
          </PixelText>
        </Section>
      ) : null}
      {topHandshaker ? (
        <Section title="TOP HANDSHAKER">
          <PersonRow line={plural(topHandshaker.handshakes, 'handshake', 'handshakes')} person={topHandshaker} />
        </Section>
      ) : null}
      <Section title="YOU MET">
        {you.met.length > 0 ? (
          you.met.map((p) => <PersonRow key={p.address} person={p} />)
        ) : (
          <PixelText variant="small">You didn&apos;t shake hands here.</PixelText>
        )}
      </Section>
      <PixelButton accessibilityLabel="Share the recap" label="SHARE" onPress={() => setSharing(true)} />
      {sharing ? (
        <ShareSheet
          card={(onLogo) => <RecapShareCard onLogo={onLogo} recap={recap} />}
          fallbackText={recapShareText(recap)}
          logoCount={recapLogoCount(recap)}
          onClose={() => setSharing(false)}
          summary={recapShareSummary(recap)}
        />
      ) : null}
    </>
  )
}

/** The recap of a room you joined: its numbers, its top tokens and the people you met, with a share. */
export function RecapFeature() {
  const { roomId } = useLocalSearchParams<{ roomId: string }>()
  const back = useBackOrHome()
  const { data, error, refetch } = useRecap(roomId)
  const missing = error instanceof ApiError && error.code === 'not_found'
  const recap = missing ? undefined : data

  return (
    <NightSky>
      <PixelHeader onBack={back} title="RECAP" />
      <ScrollView contentContainerClassName="gap-5 px-4" contentContainerStyle={{ paddingBottom: 24 }}>
        {recap ? (
          <Recap recap={recap} />
        ) : (
          <View accessibilityLiveRegion="polite" className="gap-3">
            <PixelText variant="small">
              {missing ? 'No recap for this room.' : error ? "Recap didn't load." : 'Loading…'}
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
