import { Linking, Pressable } from 'react-native'

import { PixelText } from '@/features/pixel/ui/pixel-text'

/** The attribution Coingecko asks for next to its data; it opens their API page. */
export function CoingeckoAttribution() {
  return (
    <Pressable
      accessibilityRole="link"
      hitSlop={{ bottom: 12, top: 12 }}
      onPress={() => void Linking.openURL('https://www.coingecko.com/en/api/')}
    >
      <PixelText style={{ textDecorationLine: 'underline' }} variant="small">
        Powered by Coingecko API
      </PixelText>
    </Pressable>
  )
}
