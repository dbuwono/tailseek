import type { TextProps } from 'react-native'

import { formatPrice } from '@/features/holdings/util/quote'
import { TsText } from '@/features/ui/ui/ts-text'

/** A dollar price with dimmed decimals: "$0" in the text colour, ".84" in grey. */
export function TsPrice({ usd, ...props }: TextProps & { usd: number }) {
  const [whole, decimals] = formatPrice(usd).split('.')
  return (
    <TsText numberOfLines={1} variant="price" {...props}>
      {whole}
      {decimals ? <TsText className="text-ts-text-2" variant="price">{`.${decimals}`}</TsText> : null}
    </TsText>
  )
}
