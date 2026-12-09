import type { Aggregates } from '@tailseek/sdk'
import { View } from 'react-native'

import { CoingeckoAttribution } from '@/features/pixel/ui/coingecko-attribution'
import { PixelChip } from '@/features/pixel/ui/pixel-chip'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'
import type { SocketStatus } from '@/features/rooms/data-access/use-room-socket'
import { formatDays, formatSignedPct, formatWhole } from '@/features/rooms/util/format-stat'

function Block({ children, title }: { children: React.ReactNode; title: string }) {
  return (
    <PixelPanel>
      <View className="gap-2 p-3">
        <PixelText variant="label">{title}</PixelText>
        {children}
      </View>
    </PixelPanel>
  )
}

/** The second tab: counts, Shared Bag, Room vs Market and Room Pulse. */
export function RoomStats({ aggregates, status }: { aggregates: Aggregates; status: SocketStatus }) {
  const { fearGreed, ghostCount, memberCount, pulsePct, roomPnlPct, sharedBag } = aggregates
  return (
    <View style={{ gap: 12 }}>
      <Block title="MEMBERS">
        <View className="flex-row gap-2">
          <PixelChip label={`${memberCount} inside`.toUpperCase()} />
          <PixelChip label={`${ghostCount} ${ghostCount === 1 ? 'ghost' : 'ghosts'}`.toUpperCase()} tone="violet" />
        </View>
      </Block>
      <Block title="SHARED BAG">
        {sharedBag.length === 0 ? (
          <PixelText variant="small">Needs 3 holders of a token.</PixelText>
        ) : (
          sharedBag.map((t) => (
            <View className="flex-row items-center gap-2" key={t.token}>
              <PixelText className="flex-1" numberOfLines={1}>
                {t.symbol}
              </PixelText>
              <PixelText variant="small">{`${t.holders} holders`}</PixelText>
              <PixelText variant="small">{`avg ${formatDays(t.avgHoldDays)}d`}</PixelText>
            </View>
          ))
        )}
      </Block>
      <Block title="ROOM VS MARKET">
        <View className="flex-row gap-6">
          <View>
            <PixelText style={{ color: PX.amber }} variant="number">
              {formatSignedPct(roomPnlPct, 1)}
            </PixelText>
            <PixelText variant="small">Room PnL</PixelText>
          </View>
          <View>
            <PixelText style={{ color: PX.amber }} variant="number">
              {formatWhole(fearGreed)}
            </PixelText>
            <PixelText variant="small">Fear & Greed</PixelText>
          </View>
        </View>
        <CoingeckoAttribution />
      </Block>
      <Block title="ROOM PULSE">
        <View className="flex-row items-center gap-3">
          <PixelText style={{ color: PX.amber }} variant="number">
            {formatSignedPct(pulsePct, 2)}
          </PixelText>
          {status === 'open' && pulsePct !== null ? <PixelChip label="LIVE" tone="coral" /> : null}
        </View>
        <CoingeckoAttribution />
      </Block>
    </View>
  )
}
