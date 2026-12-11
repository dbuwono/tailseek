import type { RecapResponse } from '@tailseek/sdk'
import { View } from 'react-native'

import {
  SHARE,
  ShareBigNumber,
  ShareFrame,
  ShareLogo,
  ShareText,
  ShareTokenRow,
  ShareTriangle,
} from '@/features/card/ui/share-frame'
import { recapShareText } from '@/features/card/util/share-text'
import { formatChange, quoteTone } from '@/features/holdings/util/quote'
import { shortDate } from '@/features/network/util/met-line'
import { formatDuration } from '@/features/recap/util/format-duration'
import { formatSignedPct } from '@/features/rooms/util/format-stat'
import { TsRoomPoster } from '@/features/ui/ui/ts-room-poster'
import { withoutDemoPrefix } from '@/features/ui/util/poster-look'

const top3 = (recap: RecapResponse) => recap.topTokens.slice(0, 3)

/** How many remote logos the card loads; the share waits for that many. */
export const recapLogoCount = (recap: RecapResponse) => top3(recap).filter((t) => t.quote?.imageUrl).length

/** The one big number: room PnL, or the handshakes when the room has no such number. */
function bigNumber(recap: RecapResponse): { label: string; tone?: 'down' | 'up'; value: string } {
  if (recap.roomPnlPct === null) return { label: 'HANDSHAKES', value: String(recap.handshakes) }
  const value = formatSignedPct(recap.roomPnlPct, 1)
  return {
    label: 'ROOM PNL',
    tone: value.startsWith('+') ? 'up' : value.startsWith('-') ? 'down' : undefined,
    value,
  }
}

/** What a screen reader says for the image. */
export function recapShareSummary(recap: RecapResponse) {
  const big = bigNumber(recap)
  return `${recap.room.name} on Tailseek. ${big.label.toLowerCase()}: ${big.value}. ${recapShareText(recap)}`
}

function Stat({ first, label, value }: { first?: boolean; label: string; value: string }) {
  return (
    <View style={{ borderLeftColor: SHARE.line, borderLeftWidth: first ? 0 : 1, flex: 1, paddingLeft: first ? 0 : 16 }}>
      <ShareText
        adjustsFontSizeToFit
        numberOfLines={1}
        style={{ fontSize: 20, letterSpacing: -0.7, lineHeight: 26 }}
        weight="display"
      >
        {value}
      </ShareText>
      <ShareText numberOfLines={1} style={{ color: SHARE.text2, fontSize: 13, lineHeight: 18 }}>
        {label}
      </ShareText>
    </View>
  )
}

/** The 24 h change of a token: a triangle and the percent in green or red; grey with no triangle when flat. */
function Change({ pct }: { pct: number }) {
  const tone = ({ coral: 'down', green: 'up', plain: null } as const)[quoteTone(pct)]
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', gap: 3 }}>
      {tone ? <ShareTriangle size={8} tone={tone} /> : null}
      <ShareText style={{ color: tone ? SHARE[tone] : SHARE.text2, fontSize: 15, lineHeight: 20 }} weight="medium">
        {formatChange(pct).replace(/^[+-]/, '')}
      </ShareText>
    </View>
  )
}

/**
 * The share image of a room recap: the room's poster, name and date, one big number, three counts and the top 3
 * tokens with their 24 h change. No person, no address, no location and no room URL.
 */
export function RecapShareCard({ onLogo, recap }: { onLogo: () => void; recap: RecapResponse }) {
  const { handshakes, peakMembers, room } = recap
  return (
    <ShareFrame label="Room recap">
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 14, paddingTop: 24 }}>
        <TsRoomPoster name={room.name} roomId={room.id} size={56} />
        <View style={{ flex: 1 }}>
          <ShareText
            adjustsFontSizeToFit
            minimumFontScale={0.6}
            numberOfLines={1}
            style={{ fontSize: 22, letterSpacing: -0.77, lineHeight: 28 }}
            weight="display"
          >
            {withoutDemoPrefix(room.name)}
          </ShareText>
          <ShareText style={{ color: SHARE.text2, fontSize: 14, lineHeight: 20 }}>
            {shortDate(room.createdAt)}
          </ShareText>
        </View>
      </View>
      <View style={{ paddingTop: 24 }}>
        <ShareBigNumber {...bigNumber(recap)} />
      </View>
      <View
        style={{
          borderBottomWidth: 1,
          borderColor: SHARE.line,
          borderTopWidth: 1,
          flexDirection: 'row',
          marginBottom: 8,
          marginTop: 16,
          paddingVertical: 13,
        }}
      >
        <Stat first label="Duration" value={formatDuration(room.createdAt, room.closedAt)} />
        <Stat label="People" value={peakMembers > 0 ? String(peakMembers) : '—'} />
        <Stat label="Handshakes" value={String(handshakes)} />
      </View>
      {top3(recap).map((t) => (
        <ShareTokenRow
          height={38}
          key={t.token}
          logo={<ShareLogo onSettled={onLogo} symbol={t.symbol} uri={t.quote?.imageUrl} />}
          right={t.quote?.change24hPct != null ? <Change pct={t.quote.change24hPct} /> : null}
          symbol={t.symbol}
        />
      ))}
    </ShareFrame>
  )
}
