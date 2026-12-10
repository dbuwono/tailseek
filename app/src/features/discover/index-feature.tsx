import type { IndexResponse, IndexRoom, IndexToken } from '@tailseek/sdk'
import { useRouter } from 'expo-router'
import type { ReactNode } from 'react'
import { RefreshControl, ScrollView, View } from 'react-native'

import { useIrlIndex } from '@/features/discover/data-access/use-irl-index'
import { MovementBadge } from '@/features/discover/ui/movement-badge'
import { movementSpoken, shareBarWidth, totalsLine, weekChip } from '@/features/discover/util/irl-index'
import { heldLine, holdersLabel, topCardLabel } from '@/features/discover/util/top-token-label'
import { useOpenEventRoom } from '@/features/token/data-access/use-open-event-room'
import { useOpenToken } from '@/features/token/data-access/use-open-token'
import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'
import { TsCard } from '@/features/ui/ui/ts-card'
import { TsChange } from '@/features/ui/ui/ts-change'
import { TsCoingeckoAttribution } from '@/features/ui/ui/ts-coingecko-attribution'
import { TsHeader } from '@/features/ui/ui/ts-header'
import { TsIcon } from '@/features/ui/ui/ts-icon'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsPrice } from '@/features/ui/ui/ts-price'
import { TsRoomPoster } from '@/features/ui/ui/ts-room-poster'
import { TsScreen } from '@/features/ui/ui/ts-screen'
import { TsSeal } from '@/features/ui/ui/ts-seal'
import { TsBone, TsSkeleton } from '@/features/ui/ui/ts-skeleton'
import { TsState } from '@/features/ui/ui/ts-state'
import { TsTag } from '@/features/ui/ui/ts-tag'
import { TsText } from '@/features/ui/ui/ts-text'
import { TsTokenLogo } from '@/features/ui/ui/ts-token-logo'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'
import { withoutDemoPrefix } from '@/features/ui/util/poster-look'

/** The white card that holds a group of rows; the rows bring their own hairlines. */
const GROUP = {
  alignItems: 'stretch',
  flexDirection: 'column',
  gap: 0,
  marginHorizontal: TS_GUTTER,
  overflow: 'hidden',
  padding: 0,
} as const
const ROW = { alignItems: 'center', flexDirection: 'row', gap: 10, minHeight: 64, paddingHorizontal: 14 } as const
const hairline = (first: boolean) => ({ borderTopColor: TS.line, borderTopWidth: first ? 0 : 1 })
const SMALL = { fontSize: 12, lineHeight: 16 } as const
const NAME = { fontSize: 15, lineHeight: 20 } as const

/** The heading of a section with a quiet note across from it. */
function Section({ note, title }: { note?: string; title: string }) {
  return (
    <View
      style={{
        alignItems: 'baseline',
        flexDirection: 'row',
        gap: 12,
        justifyContent: 'space-between',
        paddingBottom: 12,
        paddingHorizontal: TS_GUTTER,
        paddingTop: 28,
      }}
    >
      <TsText accessibilityRole="header" variant="heading">
        {title}
      </TsText>
      {note ? (
        <TsText numberOfLines={1} style={[SMALL, { flexShrink: 1 }]} variant="meta">
          {note}
        </TsText>
      ) : null}
    </View>
  )
}

/** What never changes: the big title, the line under it and the trust line. It shows while the index loads too. */
function Intro() {
  return (
    <View style={{ paddingHorizontal: TS_GUTTER, paddingTop: 16 }}>
      <TsText
        accessibilityRole="header"
        className="font-display-extrabold"
        style={{ fontSize: 40, letterSpacing: -1.4, lineHeight: 44 }}
      >
        IRL Index
      </TsText>
      <TsText className="text-ts-text-2" style={{ marginTop: 6 }}>
        What people at Solana events actually hold.
      </TsText>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6, marginTop: 10 }}>
        <TsSeal />
        <TsText className="font-inter-medium" style={[SMALL, { color: TS.accentInk, flexShrink: 1 }]}>
          Verified Seeker wallets · real rooms · this week
        </TsText>
      </View>
    </View>
  )
}

/** The jade chip in the bar: "Week 50 · resets Monday". */
function WeekChip({ week }: { week: number }) {
  return (
    <View
      style={{
        alignItems: 'center',
        backgroundColor: TS.accentSoft,
        borderRadius: 14,
        flexDirection: 'row',
        gap: 6,
        height: 28,
        paddingHorizontal: 12,
      }}
    >
      <View style={{ backgroundColor: TS.accent, borderRadius: 3, height: 6, width: 6 }} />
      <TsText className="font-inter-semibold" style={[SMALL, { color: TS.accentInk }]}>
        {weekChip(week)}
      </TsText>
    </View>
  )
}

/** The week in numbers, side by side: people and events. A small week has no people count, so it shows the events alone. */
function Totals({ totals }: { totals: IndexResponse['totals'] }) {
  const cells = [
    ...(totals.people == null ? [] : [{ label: totals.people === 1 ? 'person' : 'people', n: totals.people }]),
    { label: totals.events === 1 ? 'event' : 'events', n: totals.events },
  ]
  return (
    <TsCard accessibilityLabel={totalsLine(totals)} accessible style={[GROUP, { flexDirection: 'row', marginTop: 18 }]}>
      {cells.map((cell, i) => (
        <View
          key={cell.label}
          style={{
            alignItems: 'center',
            borderLeftColor: TS.line,
            borderLeftWidth: i === 0 ? 0 : 1,
            flex: 1,
            paddingVertical: 14,
          }}
        >
          <TsText className="font-display-extrabold" style={{ fontSize: 26, letterSpacing: -0.8, lineHeight: 30 }}>
            {cell.n}
          </TsText>
          <TsText className="font-inter-medium" style={SMALL} variant="meta">
            {cell.label}
          </TsText>
        </View>
      ))}
    </TsCard>
  )
}

/**
 * One token of the ranking: its rank over how it moved, the logo, the symbol over its holders and events with a thin
 * bar for its share of the week's people (no bar in a small week), and the price over its 24 h change. The whole row is
 * one button that opens the token.
 */
function TokenRow({ index, token }: { index: number; token: IndexToken }) {
  const openToken = useOpenToken()
  const { change24hPct = null, imageUrl, priceUsd = null } = token.quote ?? {}
  const share = shareBarWidth(token.sharePct)
  return (
    <TsPressScale
      accessibilityLabel={`${topCardLabel(token.rank, token)}, ${movementSpoken(token)}`}
      accessibilityRole="button"
      onPress={() => openToken(token.token)}
      scale={0.98}
      style={[ROW, hairline(index === 0)]}
    >
      <View style={{ alignItems: 'center', gap: 1, width: 30 }}>
        <TsText
          className="font-display-extrabold"
          style={{ color: token.rank === 1 ? TS.accent : TS.text, lineHeight: 20 }}
        >
          {token.rank}
        </TsText>
        <MovementBadge delay={Math.min(index, 12) * 30} token={token} />
      </View>
      <TsTokenLogo uri={imageUrl} />
      <View style={{ flex: 1, gap: 1, paddingVertical: 7 }}>
        <TsText numberOfLines={1} style={NAME} variant="rowTitle">
          {token.symbol || 'Unknown token'}
        </TsText>
        <TsText numberOfLines={1} style={SMALL} variant="meta">
          {heldLine(token)}
        </TsText>
        {share == null ? null : (
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6, marginTop: 2 }}>
            <View style={{ backgroundColor: TS.fill, borderRadius: 2, flex: 1, height: 4, overflow: 'hidden' }}>
              <View style={{ backgroundColor: TS.accent, borderRadius: 2, height: 4, width: `${share}%` }} />
            </View>
            <TsText
              className="font-inter-semibold"
              style={{ fontSize: 10, lineHeight: 12, textAlign: 'right', width: 28 }}
              variant="meta"
            >
              {`${Math.round(share)}%`}
            </TsText>
          </View>
        )}
      </View>
      <View style={{ alignItems: 'flex-end', maxWidth: 104 }}>
        {priceUsd != null ? <TsPrice style={{ fontSize: 14 }} usd={priceUsd} /> : null}
        {change24hPct != null ? <TsChange pct={change24hPct} /> : null}
      </View>
    </TsPressScale>
  )
}

/** A token that entered the top 25 this week, as a small card: the logo, its rank in jade, the symbol and its holders. */
function NewCard({ token }: { token: IndexToken }) {
  const openToken = useOpenToken()
  return (
    <TsPressScale
      accessibilityLabel={`Number ${token.rank}, ${token.symbol || 'Unknown token'}, ${holdersLabel(token.holders)}, new this week`}
      accessibilityRole="button"
      onPress={() => openToken(token.token)}
    >
      <TsCard style={{ alignItems: 'stretch', flexDirection: 'column', gap: 8, padding: 12, width: 112 }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
          <TsTokenLogo size={32} uri={token.quote?.imageUrl} />
          <TsText className="font-display-extrabold" style={{ color: TS.accent, fontSize: 18 }}>
            {`#${token.rank}`}
          </TsText>
        </View>
        <View>
          <TsText numberOfLines={1} style={NAME} variant="rowTitle">
            {token.symbol || 'Unknown token'}
          </TsText>
          <TsText numberOfLines={1} style={SMALL} variant="meta">
            {holdersLabel(token.holders)}
          </TsText>
        </View>
      </TsCard>
    </TsPressScale>
  )
}

/** A row that opens something, inside a group: what it shows, then a chevron. It shrinks a little while pressed. */
function OpenRow(props: { children: ReactNode; first: boolean; label: string; onPress: () => void }) {
  return (
    <TsPressScale
      accessibilityLabel={props.label}
      accessibilityRole="button"
      onPress={props.onPress}
      scale={0.98}
      style={[ROW, { gap: 12 }, hairline(props.first)]}
    >
      {props.children}
      <TsIcon color={TS.text3} name="chevron" size={18} strokeWidth={2} />
    </TsPressScale>
  )
}

/** One of the rooms where the first token is held the most: the poster, the name, and how many hold it there. It opens the room. */
function HeldAtRow({ first, room, symbol }: { first: boolean; room: IndexRoom; symbol: string }) {
  const open = useOpenEventRoom(room.id)
  const name = room.demo ? withoutDemoPrefix(room.name) : room.name
  const line = `${room.holders} ${room.holders === 1 ? 'holds' : 'hold'} ${symbol}`
  return (
    <OpenRow first={first} label={`${name}. ${line}`} onPress={open}>
      <TsRoomPoster name={room.name} roomId={room.id} size={40} />
      <View style={{ flex: 1 }}>
        <TsText numberOfLines={1} style={NAME} variant="rowTitle">
          {name}
        </TsText>
        <TsText numberOfLines={1} style={SMALL} variant="meta">
          {line}
        </TsText>
      </View>
      {room.demo ? <TsTag label="DEMO" tone="outline" /> : null}
    </OpenRow>
  )
}

/** The index while it loads: the totals, the heading and eight rows in the shape of the ranking. */
function IndexSkeleton() {
  return (
    <TsSkeleton label="Loading the index">
      <TsBone height={76} radius={16} style={{ marginHorizontal: TS_GUTTER, marginTop: 18 }} />
      <View style={{ paddingBottom: 12, paddingHorizontal: TS_GUTTER, paddingTop: 28 }}>
        <TsBone line={28} width={88} />
      </View>
      <TsCard style={[GROUP, { boxShadow: undefined }]}>
        {Array.from({ length: 8 }, (_, i) => (
          <View key={i} style={[ROW, hairline(i === 0)]}>
            <View style={{ alignItems: 'center', gap: 1, width: 30 }}>
              <TsBone line={20} width={14} />
              <TsBone line={14} width={20} />
            </View>
            <TsBone size={36} />
            <View style={{ flex: 1 }}>
              <TsBone line={20} width={i % 2 ? 72 : 56} />
              <TsBone line={16} width={i % 3 ? 124 : 108} />
              <TsBone height={4} radius={2} style={{ marginTop: 2 }} />
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <TsBone line={20} width={64} />
              <TsBone line={18} width={40} />
            </View>
          </View>
        ))}
      </TsCard>
    </TsSkeleton>
  )
}

/** The loaded index: the totals, the ranking, the tokens that are new, and the rooms that hold the first token the most. */
function Ranking({ data }: { data: IndexResponse }) {
  const openToken = useOpenToken()
  const first = data.tokens[0]
  // In a first week every token is new, so the strip would only say the list again.
  const fresh =
    data.newThisWeek.length < data.tokens.length ? data.tokens.filter((t) => data.newThisWeek.includes(t.token)) : []
  const heldAt = data.mostHeldAt?.token === first.token ? data.mostHeldAt.rooms : []
  const moreEvents = first.events - heldAt.length
  const symbol = first.symbol || 'it'
  return (
    <>
      <Totals totals={data.totals} />
      {data.demo ? (
        <TsText style={{ paddingHorizontal: TS_GUTTER, paddingTop: 10 }} variant="meta">
          Includes demo data
        </TsText>
      ) : null}
      <Section note={data.totals.people == null ? undefined : 'bar = share of people'} title="Top 25" />
      <TsCard style={GROUP}>
        {data.tokens.map((token, i) => (
          <TokenRow index={i} key={token.token} token={token} />
        ))}
      </TsCard>
      {data.tokens.some((t) => t.quote) ? (
        <View style={{ paddingTop: 8 }}>
          <TsCoingeckoAttribution />
        </View>
      ) : null}
      {fresh.length > 0 ? (
        <>
          <Section note={`${fresh.length} entered the top 25`} title="New this week" />
          <ScrollView
            contentContainerStyle={{ gap: 10, paddingBottom: 8, paddingHorizontal: TS_GUTTER, paddingTop: 2 }}
            horizontal
            showsHorizontalScrollIndicator={false}
          >
            {fresh.map((token) => (
              <NewCard key={token.token} token={token} />
            ))}
          </ScrollView>
        </>
      ) : null}
      {heldAt.length > 0 ? (
        <>
          <Section note={`${symbol} · #1`} title="Most held at" />
          <TsCard style={GROUP}>
            {heldAt.map((room, i) => (
              <HeldAtRow first={i === 0} key={room.id} room={room} symbol={symbol} />
            ))}
            {moreEvents > 0 ? (
              <OpenRow
                first={false}
                label={`${moreEvents} more ${moreEvents === 1 ? 'event' : 'events'}`}
                onPress={() => openToken(first.token)}
              >
                <TsText className="font-inter-medium" style={{ flex: 1 }}>
                  {`+ ${moreEvents} more ${moreEvents === 1 ? 'event' : 'events'}`}
                </TsText>
              </OpenRow>
            ) : null}
          </TsCard>
        </>
      ) : null}
    </>
  )
}

/**
 * The IRL Index: the 25 tokens that people at this week's events hold the most, each with how it moved since last
 * week. Under them, the tokens that are new and the rooms that hold the first one the most. Every token opens its
 * detail and every room opens. Pull down to refresh; the week resets on Monday.
 */
export function IndexFeature() {
  const router = useRouter()
  const tabBarSpace = useTabBarSpace()
  const { data, isPending, isRefetching, refetch } = useIrlIndex()
  return (
    <TsScreen>
      <TsHeader onBack={() => router.back()} right={data ? <WeekChip week={data.week.number} /> : null} />
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, paddingBottom: tabBarSpace + 16 }}
        refreshControl={
          <RefreshControl
            colors={[TS.accent]}
            onRefresh={() => void refetch()}
            progressBackgroundColor={TS.surface}
            refreshing={isRefetching}
            tintColor={TS.accent}
          />
        }
      >
        <Intro />
        {isPending ? (
          <IndexSkeleton />
        ) : !data ? (
          <TsState kind="error" onRetry={() => void refetch()} text="Index didn't load." />
        ) : data.tokens.length === 0 ? (
          <TsState kind="empty" text="Join a room to start it." title="No tokens yet this week" />
        ) : (
          <Ranking data={data} />
        )}
      </ScrollView>
    </TsScreen>
  )
}
