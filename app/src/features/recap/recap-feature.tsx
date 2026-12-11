import type { RecapResponse } from '@tailseek/sdk'
import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native'
import Animated, { FadeIn } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Path } from 'react-native-svg'

import { ApiError } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'
import { ShareSheet } from '@/features/card/ui/share-sheet'
import { recapShareText } from '@/features/card/util/share-text'
import { useBackOrHome } from '@/features/core/data-access/use-back-or-home'
import { ellipsify } from '@/features/core/util/ellipsify'
import { useOpenProfile } from '@/features/network/data-access/use-open-profile'
import { shortDate } from '@/features/network/util/met-line'
import { CoverButton } from '@/features/profile/ui/profile-header'
import { useRecap } from '@/features/recap/data-access/use-recap'
import { RecapShareCard, recapLogoCount, recapShareSummary } from '@/features/recap/ui/recap-share-card'
import { formatDuration } from '@/features/recap/util/format-duration'
import { formatSignedPct } from '@/features/rooms/util/format-stat'
import { useOpenToken } from '@/features/token/data-access/use-open-token'
import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'
import { TsAvatar } from '@/features/ui/ui/ts-avatar'
import { TsButton } from '@/features/ui/ui/ts-button'
import { TsChange } from '@/features/ui/ui/ts-change'
import { TsCoingeckoAttribution } from '@/features/ui/ui/ts-coingecko-attribution'
import { TsHeader } from '@/features/ui/ui/ts-header'
import { TsIcon } from '@/features/ui/ui/ts-icon'
import { TsIconExtra } from '@/features/ui/ui/ts-icon-extra'
import { TsPrice } from '@/features/ui/ui/ts-price'
import { TsRoomPoster } from '@/features/ui/ui/ts-room-poster'
import { TsRow } from '@/features/ui/ui/ts-row'
import { TsScreen } from '@/features/ui/ui/ts-screen'
import { TsSeal } from '@/features/ui/ui/ts-seal'
import { TsSectionHeader } from '@/features/ui/ui/ts-section-header'
import { TsBone, TsSkeleton, TsSkeletonHeading, TsSkeletonRows } from '@/features/ui/ui/ts-skeleton'
import { TsState } from '@/features/ui/ui/ts-state'
import { TsTag } from '@/features/ui/ui/ts-tag'
import { TsText } from '@/features/ui/ui/ts-text'
import { TsTokenLogo } from '@/features/ui/ui/ts-token-logo'
import { tapLight } from '@/features/ui/util/haptics'
import { posterLook, withoutDemoPrefix } from '@/features/ui/util/poster-look'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** One of the three numbers under the title, in a row split by hairlines. The value shrinks to stay on one line. */
function Stat({ first, label, value }: { first?: boolean; label: string; value: string }) {
  return (
    <View
      accessibilityLabel={`${label.toLowerCase()}: ${value}`}
      accessible
      style={{ borderLeftColor: TS.line, borderLeftWidth: first ? 0 : 1, flex: 1, paddingLeft: first ? 0 : 16 }}
    >
      <TsText adjustsFontSizeToFit numberOfLines={1} variant="heading">
        {value}
      </TsText>
      <TsText numberOfLines={1} variant="meta">
        {label}
      </TsText>
    </View>
  )
}

type Person = { address: string; demo?: boolean; skrName?: string | null; verified?: boolean }

/**
 * A person of the recap: the orb, the name with the seal and an optional second line. A tap opens the profile; your
 * own row opens nothing, because you have no profile page.
 */
function PersonRow({
  handshakes,
  last,
  line,
  person,
}: {
  handshakes?: number
  last?: boolean
  line?: string
  person: Person
}) {
  const { session } = useSession()
  const openProfile = useOpenProfile()
  const name = person.skrName ?? ellipsify(person.address, 4)
  const self = person.address === session?.address
  const label = [`${name}${person.verified ? ', verified Seeker' : ''}`, line].filter(Boolean).join('. ')
  const row = (
    <TsRow
      chevron={!self && handshakes === undefined}
      last={last}
      leading={<TsAvatar address={person.address} demo={person.demo} size={44} />}
      subtitle={line}
      title={name}
      titleAfter={
        <>
          {person.verified ? <TsSeal size={15} /> : null}
          {person.demo ? <TsTag label="DEMO" tone="outline" /> : null}
        </>
      }
      trailing={
        handshakes === undefined ? null : (
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
            <TsIcon color={TS.text2} name="handshake" size={20} />
            <TsText style={{ fontSize: 17, lineHeight: 22 }} variant="rowTitle">
              {handshakes}
            </TsText>
          </View>
        )
      }
    />
  )
  if (self) {
    return (
      <View accessibilityLabel={`${label}. You`} accessible>
        {row}
      </View>
    )
  }
  return (
    <Pressable
      accessibilityHint="Opens the profile"
      accessibilityLabel={label}
      accessibilityRole="button"
      onPress={() => openProfile(person.address)}
      style={({ pressed }) => ({ backgroundColor: pressed ? TS.tabOn : undefined })}
    >
      {row}
    </Pressable>
  )
}

function TokenRow({ last, token }: { last: boolean; token: RecapResponse['topTokens'][number] }) {
  const openToken = useOpenToken()
  const { change24hPct = null, imageUrl, priceUsd = null } = token.quote ?? {}
  return (
    <TsRow
      accessibilityHint="Opens the token"
      last={last}
      leading={<TsTokenLogo size={40} symbol={token.symbol} uri={imageUrl} />}
      onPress={() => openToken(token.token)}
      subtitle={plural(token.holders, 'holder', 'holders')}
      title={token.symbol}
      trailing={
        priceUsd != null || change24hPct != null ? (
          <View style={{ alignItems: 'flex-end' }}>
            {priceUsd != null ? <TsPrice style={{ fontSize: 17, lineHeight: 22 }} usd={priceUsd} /> : null}
            {change24hPct != null ? <TsChange pct={change24hPct} /> : null}
          </View>
        ) : null
      }
    />
  )
}

/** Room PnL as one big number: a triangle and the percent in green or red; plain when flat. */
function RoomVsMarket({ pct }: { pct: number }) {
  const text = formatSignedPct(pct, 1)
  const up = text.startsWith('+')
  const flat = !up && !text.startsWith('-')
  const color = flat ? TS.text : up ? TS.up : TS.down
  return (
    <View accessibilityLabel={`Room PnL: ${text}`} accessible style={{ paddingHorizontal: TS_GUTTER }}>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
        {flat ? null : (
          <Svg height={20} viewBox="0 0 8 8" width={20}>
            <Path d={up ? 'M0 7h8L4 1z' : 'M0 1h8L4 7z'} fill={color} />
          </Svg>
        )}
        <TsText
          className="font-display-extrabold"
          style={{ color, fontSize: 44, letterSpacing: -1.54, lineHeight: 48 }}
        >
          {text.replace(/^[+-]/, '')}
        </TsText>
      </View>
      <TsText className="text-ts-text-2" style={{ lineHeight: 20, marginTop: 4 }}>
        The room&apos;s bag against the market
      </TsText>
    </View>
  )
}

function Recap({ onBack, recap }: { onBack: () => void; recap: RecapResponse }) {
  const { handshakes, peakMembers, room, roomPnlPct, topHandshaker, topTokens, you } = recap
  const insets = useSafeAreaInsets()
  const tabBarSpace = useTabBarSpace()
  const { width } = useWindowDimensions()
  const [sharing, setSharing] = useState(false)
  const tokens = topTokens.slice(0, 3)
  const { bg } = posterLook(room.id, room.name)
  const date = shortDate(room.createdAt)
  const share = () => {
    tapLight()
    setSharing(true)
  }
  return (
    <>
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }} style={{ flex: 1 }}>
        {/* The one decorative moment: the top of the page takes a light tint of the poster's ground. */}
        <View
          style={{
            backgroundImage: `linear-gradient(180deg, ${bg}26, ${TS.bg})`,
            height: insets.top + 420,
            left: 0,
            position: 'absolute',
            right: 0,
            top: 0,
          }}
        />
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            paddingHorizontal: TS_GUTTER,
            paddingTop: insets.top + 12,
          }}
        >
          <CoverButton accessibilityLabel="Back" onPress={onBack}>
            <TsIcon name="back" size={18} strokeWidth={2} />
          </CoverButton>
          <CoverButton accessibilityLabel="Share the recap" onPress={share}>
            <TsIconExtra name="share" size={18} />
          </CoverButton>
        </View>
        <Animated.View entering={FadeIn.duration(220)}>
          <View
            style={{
              alignSelf: 'center',
              borderRadius: 20,
              boxShadow: '0 12px 32px rgba(10,11,13,0.14)',
              marginTop: 8,
            }}
          >
            <TsRoomPoster name={room.name} radius={20} roomId={room.id} size={width - 2 * TS_GUTTER} />
          </View>
          <View style={{ paddingHorizontal: TS_GUTTER, paddingTop: 20 }}>
            <TsText accessibilityRole="header" numberOfLines={2} variant="title">
              {withoutDemoPrefix(room.name)}
            </TsText>
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6, marginTop: 10 }}>
              {date ? (
                <>
                  <TsIconExtra color={TS.text2} name="calendar" size={16} />
                  <TsText className="text-ts-text-2" style={{ lineHeight: 20, marginRight: 4 }}>
                    {date}
                  </TsText>
                </>
              ) : null}
              {room.closedAt ? <TsTag label="Ended" tone="neutral" /> : <TsTag label="Open now" tone="up" />}
            </View>
          </View>
          <View
            style={{
              borderBottomWidth: 1,
              borderColor: TS.line,
              borderTopWidth: 1,
              flexDirection: 'row',
              marginHorizontal: TS_GUTTER,
              marginTop: 20,
              paddingVertical: 12,
            }}
          >
            <Stat first label="Duration" value={formatDuration(room.createdAt, room.closedAt)} />
            <Stat label="People" value={String(peakMembers)} />
            <Stat label="Handshakes" value={String(handshakes)} />
          </View>
          {roomPnlPct !== null ? (
            <>
              <TsSectionHeader title="Room PnL" />
              <RoomVsMarket pct={roomPnlPct} />
            </>
          ) : null}
          {tokens.length > 0 ? (
            <>
              <TsSectionHeader title="Top tokens" />
              {tokens.map((t, i) => (
                <TokenRow key={t.token} last={i === tokens.length - 1} token={t} />
              ))}
              <View style={{ alignItems: 'flex-start', paddingHorizontal: TS_GUTTER }}>
                <TsCoingeckoAttribution />
              </View>
            </>
          ) : null}
          {topHandshaker ? (
            <>
              <TsSectionHeader title="Top handshaker" />
              <PersonRow
                handshakes={topHandshaker.handshakes}
                last
                line={`${plural(topHandshaker.handshakes, 'handshake', 'handshakes')} in this room`}
                person={topHandshaker}
              />
            </>
          ) : null}
          <TsSectionHeader
            secondary={you.met.length > 0 ? plural(you.met.length, 'person', 'people') : undefined}
            title="You met"
          />
          {you.met.length > 0 ? (
            you.met.map((p, i) => <PersonRow key={p.address} last={i === you.met.length - 1} person={p} />)
          ) : (
            <TsText className="text-ts-text-2" style={{ paddingHorizontal: TS_GUTTER }}>
              You didn&apos;t shake hands here.
            </TsText>
          )}
        </Animated.View>
      </ScrollView>
      <View style={{ paddingBottom: tabBarSpace, paddingHorizontal: TS_GUTTER, paddingTop: 12 }}>
        <TsButton accessibilityLabel="Share the recap" label="Share recap" onPress={share} />
      </View>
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

/** The page while the recap loads: the big poster, the name and date, the three numbers and the first rows. */
function RecapSkeleton() {
  return (
    <TsSkeleton label="Loading recap" style={{ flex: 1, overflow: 'hidden' }}>
      <TsBone radius={20} style={{ aspectRatio: 1, marginHorizontal: TS_GUTTER, marginTop: 8 }} />
      <View style={{ paddingHorizontal: TS_GUTTER, paddingTop: 20 }}>
        <TsBone line={36} width="64%" />
        <View style={{ marginTop: 10 }}>
          <TsBone line={20} width="42%" />
        </View>
      </View>
      <View
        style={{
          borderBottomWidth: 1,
          borderColor: TS.line,
          borderTopWidth: 1,
          flexDirection: 'row',
          marginHorizontal: TS_GUTTER,
          marginTop: 20,
          paddingVertical: 12,
        }}
      >
        {[0, 1, 2].map((i) => (
          <View
            key={i}
            style={{ borderLeftColor: TS.line, borderLeftWidth: i ? 1 : 0, flex: 1, paddingLeft: i ? 16 : 0 }}
          >
            <TsBone line={28} width={48} />
            <TsBone line={18} width={64} />
          </View>
        ))}
      </View>
      <TsSkeletonHeading />
      <TsSkeletonRows count={3} leading={40} />
    </TsSkeleton>
  )
}

/** The recap of a room you joined: its poster, its numbers, its top tokens and the people you met, with a share. */
export function RecapFeature() {
  const { roomId } = useLocalSearchParams<{ roomId: string }>()
  const back = useBackOrHome()
  const { data, error, refetch } = useRecap(roomId)
  const missing = error instanceof ApiError && error.code === 'not_found'
  const recap = missing ? undefined : data

  if (recap) {
    return (
      <TsScreen bottom={false} top={false}>
        <Recap onBack={back} recap={recap} />
      </TsScreen>
    )
  }
  return (
    <TsScreen>
      <TsHeader onBack={back} title={missing || error ? 'Recap' : undefined} />
      {missing ? (
        <TsState kind="empty" text="No recap for this room." />
      ) : error ? (
        <TsState kind="error" onRetry={() => void refetch()} text="Recap didn't load." />
      ) : (
        <RecapSkeleton />
      )}
    </TsScreen>
  )
}
