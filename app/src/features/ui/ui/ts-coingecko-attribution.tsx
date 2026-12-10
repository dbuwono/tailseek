import { Linking, Pressable } from 'react-native'

import { TsText } from '@/features/ui/ui/ts-text'

/** The attribution CoinGecko asks for next to its data, once a screen; it opens their API page. */
export function TsCoingeckoAttribution() {
  return (
    <Pressable
      accessibilityLabel="Data by CoinGecko"
      accessibilityRole="link"
      onPress={() => void Linking.openURL('https://www.coingecko.com/en/api/')}
      style={{ alignItems: 'center', justifyContent: 'center', minHeight: 44 }}
    >
      <TsText variant="meta">Data by CoinGecko</TsText>
    </Pressable>
  )
}
