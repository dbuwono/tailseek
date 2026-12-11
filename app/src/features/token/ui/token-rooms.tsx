import { distanceM, type Tier, type TokenDetailResponse, type TokenEventRoom } from '@tailseek/sdk'
import { View } from 'react-native'

import { useSharedFix } from '@/features/discover/data-access/use-public-rooms'
import { formatDistance } from '@/features/discover/util/format-distance'
import { useOpenEventRoom } from '@/features/token/data-access/use-open-event-room'
import { StatGrid } from '@/features/token/ui/token-market'
import { holdLabel, liveHeadline, liveRoomLine, tierMix } from '@/features/token/util/token-stats'
import { tokenStatLine } from '@/features/token/util/token-view'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsRoomPoster } from '@/features/ui/ui/ts-room-poster'
import { TsRow } from '@/features/ui/ui/ts-row'
import { TsSectionHeader } from '@/features/ui/ui/ts-section-header'
import { TsTag } from '@/features/ui/ui/ts-tag'
import { TsText } from '@/features/ui/ui/ts-text'
import { withoutDemoPrefix } from '@/features/ui/util/poster-look'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

const TIER_COLORS: Record<Tier, string> = { diamond: TS.accent, paper: TS.silver, rock: TS.text2, tourist: TS.fill2 }

function TierBar({ tiers }: { tiers: ReturnType<typeof tierMix> }) {
  return (
    <View
      accessibilityLabel={`Conviction: ${tiers.map((row) => `${row.pct}% ${row.name}`).join(', ')}`}
      accessible
      style={{ gap: 8, paddingHorizontal: 14, paddingVertical: 12, width: '100%' }}
    >
      <TsText variant="label">Conviction</TsText>
      <View style={{ borderRadius: 4, flexDirection: 'row', gap: 2, height: 8, overflow: 'hidden' }}>
        {tiers.map((row) => (
          <View key={row.tier} style={{ backgroundColor: TIER_COLORS[row.tier], flex: row.count }} />
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {tiers.map((row) => (
          <View key={row.tier} style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
            <View style={{ backgroundColor: TIER_COLORS[row.tier], borderRadius: 4, height: 8, width: 8 }} />
            <TsText variant="meta">{`${row.name} ${row.pct}%`}</TsText>
          </View>
        ))}
      </View>
    </View>
  )
}

function LiveRoomRow({ last, room }: { last: boolean; room: TokenEventRoom }) {
  const open = useOpenEventRoom(room.id)
  const shared = useSharedFix()
  const title = room.demo ? withoutDemoPrefix(room.name) : room.name
  const subtitle = liveRoomLine(room)
  const away =
    shared && room.lat !== undefined && room.lng !== undefined
      ? formatDistance(distanceM(shared.fix, { lat: room.lat, lng: room.lng })).replace(' away', '')
      : null
  return (
    <TsPressScale
      accessibilityLabel={`${title}, live. ${subtitle}`}
      accessibilityRole="button"
      onPress={open}
      scale={0.98}
    >
      <TsRow
        chevron
        last={last}
        leading={<TsRoomPoster name={room.name} roomId={room.id} size={48} />}
        subtitle={subtitle}
        title={title}
        trailing={
          away ? <TsTag label={away} tone="neutral" /> : room.demo ? <TsTag label="DEMO" tone="outline" /> : undefined
        }
      />
    </TsPressScale>
  )
}

/** Counts the rooms already show, and nothing else: no member is named or drawn here. */
export function TokenRoomsHead({ data }: { data: TokenDetailResponse }) {
  const { stats } = data
  const live = data.liveRooms ?? []
  const tiers = tierMix(stats?.tiers)
  const headline = liveHeadline(stats)
  const counted = data.events > 0 ? tokenStatLine(data) : 'Not held at an event this week.'
  const hasStats = !!stats && (stats.avgHoldDays !== null || tiers.length > 0)
  return (
    <View>
      <TsSectionHeader title="In Tailseek rooms" />
      <View style={{ gap: 2, paddingHorizontal: TS_GUTTER }}>
        <TsText variant="rowTitle">{headline ?? counted}</TsText>
        {data.demo ? <TsText variant="meta">Includes demo data</TsText> : null}
      </View>
      {hasStats ? (
        <View style={{ paddingTop: 12 }}>
          <StatGrid>
            {stats.avgHoldDays !== null ? (
              <StatGrid.Stat label="Avg hold">{holdLabel(stats.avgHoldDays)}</StatGrid.Stat>
            ) : null}
            {tiers.length > 0 ? <TierBar tiers={tiers} /> : null}
          </StatGrid>
        </View>
      ) : null}
      {live.length > 0 ? (
        <View>
          <TsSectionHeader small title="Live now" />
          {live.map((room, i) => (
            <LiveRoomRow key={room.id} last={i === live.length - 1} room={room} />
          ))}
        </View>
      ) : null}
    </View>
  )
}
