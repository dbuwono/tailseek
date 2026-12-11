import type { Aggregates } from '@tailseek/sdk'
import { Text, View } from 'react-native'

import { fearGreedBand } from '@/features/holdings/util/fear-greed'
import { roomNumbersNote } from '@/features/holdings/util/room-numbers-note'
import type { SocketStatus } from '@/features/rooms/data-access/use-room-socket'
import { formatDays, formatSignedPct, formatWhole } from '@/features/rooms/util/format-stat'
import { TsCoingeckoAttribution } from '@/features/ui/ui/ts-coingecko-attribution'
import { useOpenToken } from '@/features/token/data-access/use-open-token'
import { TsDivider } from '@/features/ui/ui/ts-divider'
import { TsEmptyLine } from '@/features/ui/ui/ts-empty-line'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsRow } from '@/features/ui/ui/ts-row'
import { TsSectionHeader } from '@/features/ui/ui/ts-section-header'
import { TsTag } from '@/features/ui/ui/ts-tag'
import { TsText } from '@/features/ui/ui/ts-text'
import { TsTokenLogo } from '@/features/ui/ui/ts-token-logo'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

/** A signed percent as a big number, green or red by the value it shows, with dimmed decimals ("+12" then ".4%"). */
function Signed({ digits, size, value }: { digits: number; size: number; value: number }) {
  const text = formatSignedPct(value, digits).replace('-', '−')
  const shown = Number(value.toFixed(digits))
  const cut = text.indexOf('.')
  const color = shown > 0 ? TS.up : shown < 0 ? TS.down : TS.text
  return (
    <TsText
      className="font-display-extrabold"
      style={{ color, fontSize: size, letterSpacing: -0.035 * size, lineHeight: size + 4 }}
    >
      {cut < 0 ? text : text.slice(0, cut)}
      {/* A plain nested Text keeps the size and weight; "8C" is the same colour at 55 %. */}
      {cut < 0 ? null : <Text style={{ color: `${color}8C` }}>{text.slice(cut)}</Text>}
    </TsText>
  )
}

function Waiting({ text }: { text: string }) {
  return <TsText variant="meta">{text}</TsText>
}

type RoomStatsProps = {
  aggregates: Aggregates
  /** Mint to image URL; a token without one shows its monogram. */
  logos: ReadonlyMap<string, string | null>
  status: SocketStatus
}

/**
 * Room statistics shown on the Bag tab.
 * The Shared Bag is each token's logo and symbol with its holders and average hold; a row opens its token.
 */
export function RoomStats({ aggregates, logos, status }: RoomStatsProps) {
  const { fearGreed, ghostCount, memberCount, pulsePct, roomPnlPct, sharedBag } = aggregates
  const band = fearGreed === null ? null : fearGreedBand(fearGreed)
  const openToken = useOpenToken()
  return (
    <View>
      <View style={{ gap: 4, paddingBottom: 16, paddingHorizontal: TS_GUTTER, paddingTop: 20 }}>
        <TsText className="text-ts-text-2" style={{ fontSize: 14, lineHeight: 20 }}>
          Room PnL
        </TsText>
        {roomPnlPct === null ? (
          <Waiting text={roomNumbersNote('pnl', aggregates)} />
        ) : (
          <Signed digits={1} size={44} value={roomPnlPct} />
        )}
        <TsText className="text-ts-text-2" style={{ fontSize: 14, lineHeight: 20 }}>
          {`${memberCount} inside · ${ghostCount} ${ghostCount === 1 ? 'ghost' : 'ghosts'}`}
        </TsText>
      </View>
      <TsDivider />
      <View style={{ gap: 4, paddingHorizontal: TS_GUTTER, paddingVertical: 16 }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
          <TsText accessibilityRole="header" style={{ fontSize: 17, lineHeight: 22 }} variant="rowTitle">
            Room pulse
          </TsText>
          {pulsePct !== null && status === 'open' ? <TsTag label="Live" tone="accent" /> : null}
          <TsText style={{ flex: 1, textAlign: 'right' }} variant="meta">
            Shared Bag since it formed
          </TsText>
        </View>
        {pulsePct === null ? (
          <Waiting text={roomNumbersNote('pulse', aggregates)} />
        ) : (
          <Signed digits={2} size={30} value={pulsePct} />
        )}
      </View>
      <TsDivider />
      <TsSectionHeader
        secondary={
          sharedBag.length > 0 ? `${sharedBag.length} ${sharedBag.length === 1 ? 'token' : 'tokens'}` : undefined
        }
        title="Shared Bag"
      />
      {sharedBag.length === 0 ? (
        <TsEmptyLine style={{ paddingBottom: 8 }} text="Needs 3 holders of a token." />
      ) : (
        sharedBag.map((t, i) => (
          <TsPressScale
            accessibilityHint="Opens the token"
            accessibilityRole="button"
            key={t.token}
            onPress={() => openToken(t.token)}
            scale={0.98}
          >
            <TsRow
              chevron
              last={i === sharedBag.length - 1}
              leading={<TsTokenLogo size={40} symbol={t.symbol} uri={logos.get(t.token)} />}
              subtitle={`${t.holders} of ${memberCount} hold · avg ${formatDays(t.avgHoldDays)}d`}
              title={t.symbol}
            />
          </TsPressScale>
        ))
      )}
      {fearGreed !== null && band ? (
        <>
          <TsSectionHeader title="Fear & Greed" />
          <View
            accessibilityLabel={`Fear and Greed ${formatWhole(fearGreed)}, ${band.label}`}
            accessible
            style={{ gap: 10, paddingHorizontal: TS_GUTTER }}
          >
            <View style={{ alignItems: 'baseline', flexDirection: 'row', gap: 8 }}>
              <TsText variant="title">{formatWhole(fearGreed)}</TsText>
              <TsText className="font-inter-medium">{band.label}</TsText>
              <TsText style={{ flex: 1, textAlign: 'right' }} variant="meta">
                Market mood today
              </TsText>
            </View>
            <View style={{ flexDirection: 'row', gap: 3 }}>
              {[0, 1, 2, 3, 4].map((i) => (
                <View
                  key={i}
                  style={{
                    backgroundColor: i === band.index ? TS.text : TS.fill2,
                    borderRadius: 4,
                    flex: 1,
                    height: 8,
                  }}
                />
              ))}
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              {['Extreme fear', 'Neutral', 'Extreme greed'].map((label) => (
                <TsText className="text-ts-text-3" key={label} style={{ fontSize: 12, lineHeight: 16 }}>
                  {label}
                </TsText>
              ))}
            </View>
          </View>
        </>
      ) : null}
      <View style={{ paddingTop: 8 }}>
        <TsCoingeckoAttribution />
      </View>
    </View>
  )
}
