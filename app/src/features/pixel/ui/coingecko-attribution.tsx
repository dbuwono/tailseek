import { Linking } from 'react-native'

import { PixelLink } from '@/features/pixel/ui/pixel-link'
import { PX } from '@/features/pixel/util/pixel-colors'

/** The attribution Coingecko asks for next to its data; it opens their API page. */
export function CoingeckoAttribution() {
  return (
    <PixelLink
      color={PX.dim}
      label="Powered by Coingecko API"
      onPress={() => void Linking.openURL('https://www.coingecko.com/en/api/')}
    />
  )
}
