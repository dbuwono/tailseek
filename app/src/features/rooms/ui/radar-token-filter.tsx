import { ScrollView } from 'react-native'

import type { RadarToken } from '@/features/rooms/util/radar-tokens'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsText } from '@/features/ui/ui/ts-text'
import { TsTokenLogo } from '@/features/ui/ui/ts-token-logo'
import { tapSelection } from '@/features/ui/util/haptics'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

type FilterToken = RadarToken & { holders: number }

type Props = {
  logos: ReadonlyMap<string, string | null>
  /** The selected mint, or null for All. */
  value: string | null
  onChange: (mint: string | null) => void
  tokens: readonly FilterToken[]
}

type ChipProps = { active: boolean; logo?: string | null; onPress: () => void; token?: FilterToken }

/** One 34 dp chip, black when on; a token chip has its logo, ticker and holder count. */
function Chip({ active, logo, onPress, token }: ChipProps) {
  return (
    <TsPressScale
      accessibilityLabel={token ? `${token.symbol}, ${token.holders} here` : 'All'}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      hitSlop={{ bottom: 5, top: 5 }}
      onPress={onPress}
      style={{
        alignItems: 'center',
        backgroundColor: active ? TS.primary : TS.fill,
        borderRadius: 17,
        flexDirection: 'row',
        gap: 6,
        height: 34,
        paddingLeft: token ? 8 : 14,
        paddingRight: token ? 12 : 14,
      }}
    >
      {token ? <TsTokenLogo size={20} symbol={token.symbol} uri={logo} /> : null}
      <TsText
        className={active ? 'font-inter-semibold text-ts-surface' : 'font-inter-medium'}
        style={{ fontSize: 14, lineHeight: 20 }}
      >
        {token ? token.symbol : 'All'}
      </TsText>
      {token ? (
        <TsText
          className="font-inter-medium"
          style={{ color: active ? 'rgba(255,255,255,0.72)' : TS.text2, fontSize: 14, lineHeight: 20 }}
        >
          {token.holders}
        </TsText>
      ) : null}
    </TsPressScale>
  )
}

/** The radar's token filter: All, then each token someone here shows, most held first. A second tap clears it. */
export function RadarTokenFilter({ logos, onChange, tokens, value }: Props) {
  const pick = (mint: string | null) => {
    if (mint === value) return
    tapSelection()
    onChange(mint)
  }
  return (
    <ScrollView
      contentContainerStyle={{ gap: 8, paddingHorizontal: TS_GUTTER, paddingTop: 12 }}
      horizontal
      showsHorizontalScrollIndicator={false}
    >
      <Chip active={value === null} onPress={() => pick(null)} />
      {tokens.map((t) => (
        <Chip
          active={value === t.mint}
          key={t.mint}
          logo={logos.get(t.mint)}
          onPress={() => pick(value === t.mint ? null : t.mint)}
          token={t}
        />
      ))}
    </ScrollView>
  )
}
