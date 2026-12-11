import { TsText } from '@/features/ui/ui/ts-text'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

/** CoinGecko and GeckoTerminal data must be credited where it shows. */
export function TokenSource({ text }: { text: string }) {
  return (
    <TsText style={{ color: TS.text3, fontSize: 12, lineHeight: 16, paddingHorizontal: TS_GUTTER, paddingTop: 8 }}>
      {text}
    </TsText>
  )
}
