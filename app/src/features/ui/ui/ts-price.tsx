import type { TextProps } from 'react-native'

import { formatPrice } from '@/features/holdings/util/quote'
import { TsText } from '@/features/ui/ui/ts-text'

export function TsPrice({ usd, ...props }: TextProps & { usd: number }) {
  const [whole, decimals] = formatPrice(usd).split('.')
  return (
    <TsText numberOfLines={1} variant="price" {...props}>
      {whole}
      {decimals ? <TsText className="text-ts-text-2" variant="price">{`.${decimals}`}</TsText> : null}
    </TsText>
  )
}
