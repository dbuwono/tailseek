import type { RecapResponse } from '@tailseek/sdk'
import { View } from 'react-native'

import { recapShareText } from '@/features/card/util/share-text'

import {
  ShareBigNumber,
  ShareChip,
  ShareFrame,
  ShareLogo,
  ShareText,
  ShareTokenRow,
} from '@/features/card/ui/share-frame'
import { formatChange, quoteTone } from '@/features/holdings/util/quote'
import { shortDate } from '@/features/network/util/met-line'
import { PX } from '@/features/pixel/util/pixel-colors'
import { formatDuration } from '@/features/recap/util/format-duration'
import { formatSignedPct } from '@/features/rooms/util/format-stat'

const top3 = (recap: RecapResponse) => recap.topTokens.slice(0, 3)

/** How many remote logos the card loads; the share waits for that many. */
export const recapLogoCount = (recap: RecapResponse) => top3(recap).filter((t) => t.quote?.imageUrl).length

/** The one big number: room vs market, or the handshakes when the room has no such number. */
function bigNumber(recap: RecapResponse) {
  if (recap.roomPnlPct === null) return { color: PX.amber, label: 'HANDSHAKES', value: String(recap.handshakes) }
  const value = formatSignedPct(recap.roomPnlPct, 1)
  const color = value.startsWith('+') ? PX.green : value.startsWith('-') ? PX.coral : PX.amber
  return { color, label: 'ROOM VS MARKET', value }
}

/** What a screen reader says for the image. */
export function recapShareSummary(recap: RecapResponse) {
  const big = bigNumber(recap)
  return `${recap.room.name} on Tailseek. ${big.label.toLowerCase()}: ${big.value}. ${recapShareText(recap)}`
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ backgroundColor: PX.panel, borderColor: PX.edge, borderWidth: 2, flex: 1, height: 44, padding: 4 }}>
      <ShareText adjustsFontSizeToFit numberOfLines={1} style={{ fontSize: 20, lineHeight: 20 }} variant="number">
        {value}
      </ShareText>
      <ShareText
        adjustsFontSizeToFit
        numberOfLines={1}
        style={{ fontSize: 8, letterSpacing: 0, lineHeight: 12 }}
        variant="label"
      >
        {label}
      </ShareText>
    </View>
  )
}

/**
 * The share image of a room recap: the room and its date, one big number, three counts and the top 3 tokens with
 * their 24 h change. No person, no address, no location and no room URL.
 */
export function RecapShareCard({ onLogo, recap }: { onLogo: () => void; recap: RecapResponse }) {
  const { handshakes, peakMembers, room } = recap
  const tokens = top3(recap)
  return (
    <ShareFrame>
      <View style={{ gap: 4 }}>
        <ShareText
          adjustsFontSizeToFit
          minimumFontScale={0.6}
          numberOfLines={1}
          style={{ fontSize: 20, lineHeight: 24 }}
        >
          {room.name}
        </ShareText>
        <ShareText style={{ lineHeight: 16 }} variant="small">
          {shortDate(room.createdAt)}
        </ShareText>
      </View>
      <ShareBigNumber {...bigNumber(recap)} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Tile label="DURATION" value={formatDuration(room.createdAt, room.closedAt)} />
        <Tile label="PEOPLE" value={peakMembers > 0 ? String(peakMembers) : '—'} />
        <Tile label="HANDSHAKES" value={String(handshakes)} />
      </View>
      <View style={{ gap: 4, minHeight: 100 }}>
        {tokens.length > 0 ? (
          <ShareText style={{ lineHeight: 16 }} variant="label">
            TOP TOKENS
          </ShareText>
        ) : null}
        {tokens.map((t) => (
          <ShareTokenRow
            chip={
              t.quote?.change24hPct != null ? (
                <ShareChip label={formatChange(t.quote.change24hPct)} tone={quoteTone(t.quote.change24hPct)} />
              ) : null
            }
            key={t.token}
            logo={<ShareLogo onSettled={onLogo} uri={t.quote?.imageUrl} />}
            symbol={t.symbol}
          />
        ))}
      </View>
    </ShareFrame>
  )
}
