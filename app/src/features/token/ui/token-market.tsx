import type { TokenMarket } from '@tailseek/sdk'
import type { ReactNode } from 'react'
import { Linking, Share, View } from 'react-native'

import { formatPrice } from '@/features/holdings/util/quote'
import { shortDate } from '@/features/network/util/met-line'
import { TokenSource } from '@/features/token/ui/token-source'
import { compactNumber, compactUsd, dexName, shortMint } from '@/features/token/util/token-stats'
import { TsChange } from '@/features/ui/ui/ts-change'
import { TsLineIcon } from '@/features/ui/ui/ts-line-icon'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsRow } from '@/features/ui/ui/ts-row'
import { TsSectionHeader } from '@/features/ui/ui/ts-section-header'
import { TsBone, TsSkeleton } from '@/features/ui/ui/ts-skeleton'
import { TsTag } from '@/features/ui/ui/ts-tag'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapLight } from '@/features/ui/util/haptics'
import { TS, TS_CARD_SHADOW, TS_GUTTER } from '@/features/ui/util/ts-colors'

const CARD = {
  backgroundColor: TS.surface,
  borderColor: TS.line,
  borderRadius: 16,
  borderWidth: 1,
  boxShadow: TS_CARD_SHADOW,
  marginHorizontal: TS_GUTTER,
} as const

function Stat({ children, label, note }: { children: ReactNode; label: string; note?: string | null }) {
  return (
    <View style={{ gap: 4, paddingHorizontal: 14, paddingVertical: 12, width: '50%' }}>
      <TsText variant="label">{label}</TsText>
      {typeof children === 'string' ? (
        <TsText numberOfLines={1} style={{ fontVariant: ['tabular-nums'] }} variant="rowTitle">
          {children}
        </TsText>
      ) : (
        children
      )}
      {note ? (
        <TsText numberOfLines={1} style={{ fontSize: 12, lineHeight: 16 }} variant="meta">
          {note}
        </TsText>
      ) : null}
    </View>
  )
}

export function StatGrid({ children }: { children: ReactNode }) {
  return <View style={[CARD, { flexDirection: 'row', flexWrap: 'wrap', paddingVertical: 2 }]}>{children}</View>
}
StatGrid.Stat = Stat

const CHANGES = [
  ['1H', 'change1hPct'],
  ['24H', 'change24hPct'],
  ['7D', 'change7dPct'],
  ['30D', 'change30dPct'],
] as const

export function TokenMarketSkeleton() {
  return (
    <TsSkeleton label="Loading market data" style={{ gap: 12, paddingHorizontal: TS_GUTTER }}>
      <TsBone height={64} radius={16} width="100%" />
      <TsBone height={196} radius={16} width="100%" />
    </TsSkeleton>
  )
}

/** A figure the source does not have is not drawn: never 0 or a guess. */
export function TokenMarketSection({ market }: { market: TokenMarket }) {
  const changes = CHANGES.flatMap(([label, key]) => (market[key] != null ? [{ label, pct: market[key] }] : []))
  const money: [string, number | null][] = [
    ['Market cap', market.marketCapUsd],
    ['FDV', market.fdvUsd],
    ['24h volume', market.volume24hUsd],
    ['Liquidity', market.liquidityUsd],
  ]
  const counts: [string, number | null][] = [
    ['Circulating', market.circulatingSupply],
    ['Total supply', market.totalSupply],
    ['Holders', market.holders],
  ]
  const figures = [...money, ...counts].filter(([, value]) => value !== null).length + (market.athUsd !== null ? 1 : 0)
  if (changes.length === 0 && figures === 0) return null
  const athNote = [
    market.athChangePct !== null ? `${market.athChangePct.toFixed(1)}%` : null,
    market.athAt ? shortDate(market.athAt) : null,
  ].filter((part) => part)
  return (
    <View>
      <TsSectionHeader title="Market" />
      <View style={{ gap: 12 }}>
        {changes.length > 0 ? (
          <View style={[CARD, { flexDirection: 'row', paddingVertical: 12 }]}>
            {changes.map(({ label, pct }) => (
              <View key={label} style={{ alignItems: 'center', flex: 1, gap: 4 }}>
                <TsText variant="label">{label}</TsText>
                <TsChange pct={pct} />
              </View>
            ))}
          </View>
        ) : null}
        {figures > 0 ? (
          <StatGrid>
            {money.map(([label, value]) =>
              value !== null ? (
                <Stat key={label} label={label}>
                  {compactUsd(value)}
                </Stat>
              ) : null,
            )}
            {counts.map(([label, value]) =>
              value !== null ? (
                <Stat key={label} label={label}>
                  {compactNumber(value)}
                </Stat>
              ) : null,
            )}
            {market.athUsd !== null ? (
              <Stat label="All-time high" note={athNote.join(' · ') || null}>
                {formatPrice(market.athUsd)}
              </Stat>
            ) : null}
          </StatGrid>
        ) : null}
      </View>
      <TokenSource
        text={
          market.listed
            ? 'Market data from CoinGecko. Liquidity from GeckoTerminal.'
            : 'Pool data from GeckoTerminal, by CoinGecko'
        }
      />
    </View>
  )
}

const open = (url: string) => {
  tapLight()
  void Linking.openURL(url).catch(() => undefined)
}

/** No clipboard module in the app, so the mint goes to the share sheet, which has Copy. */
export function TokenAboutSection({ market, mint }: { market: TokenMarket | null; mint: string }) {
  const pool = market?.topPool
  const categories = market?.categories.slice(0, 4) ?? []
  const links = [
    market?.website
      ? { label: 'Website', url: market.website, value: market.website.replace(/^https:\/\/(www\.)?|\/.*$/g, '') }
      : null,
    market?.twitter ? { label: 'X', url: `https://x.com/${market.twitter}`, value: `@${market.twitter}` } : null,
  ].filter((link) => link !== null)
  return (
    <View>
      <TsSectionHeader title="About" />
      {pool ? <TsRow title="Top pool" value={pool.dex ? `${pool.name} · ${dexName(pool.dex)}` : pool.name} /> : null}
      {categories.length > 0 ? (
        <TsRow
          title="Categories"
          trailing={
            <View
              style={{
                flexDirection: 'row',
                flexShrink: 1,
                flexWrap: 'wrap',
                gap: 6,
                justifyContent: 'flex-end',
                maxWidth: '68%',
              }}
            >
              {categories.map((category) => (
                <TsTag key={category} label={category} tone="neutral" />
              ))}
            </View>
          }
        />
      ) : null}
      <TsPressScale
        accessibilityHint="Opens the share sheet to copy the address"
        accessibilityLabel={`Mint address ${mint}`}
        accessibilityRole="button"
        onPress={() => {
          tapLight()
          void Share.share({ message: mint }).catch(() => undefined)
        }}
        scale={0.98}
      >
        <TsRow
          last={links.length === 0}
          title="Mint"
          trailing={<TsLineIcon color={TS.text3} name="share" size={18} />}
          value={shortMint(mint)}
        />
      </TsPressScale>
      {links.map((link, i) => (
        <TsPressScale
          accessibilityLabel={`${link.label}, ${link.value}`}
          accessibilityRole="link"
          key={link.label}
          onPress={() => open(link.url)}
          scale={0.98}
        >
          <TsRow chevron last={i === links.length - 1} title={link.label} value={link.value} />
        </TsPressScale>
      ))}
      {pool || categories.length > 0 ? (
        <TokenSource text="Pool and categories from GeckoTerminal, by CoinGecko" />
      ) : null}
    </View>
  )
}
