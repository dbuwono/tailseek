import { Linking } from 'react-native'

import { PixelLink } from '@/features/pixel/ui/pixel-link'

/** The attribution CoinGecko asks for next to its data; it opens their API page. */
export function CoingeckoAttribution() {
  return (
    <PixelLink
      label="Powered by CoinGecko API"
      onPress={() => void Linking.openURL('https://www.coingecko.com/en/api/')}
    />
  )
}
