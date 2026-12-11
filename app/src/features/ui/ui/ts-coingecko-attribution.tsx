import { Linking, View } from 'react-native'
import { SvgXml } from 'react-native-svg'

import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsText } from '@/features/ui/ui/ts-text'
import { COINGECKO_LOCKUP } from '@/features/ui/util/coingecko-lockup'
import { tapLight } from '@/features/ui/util/haptics'

export const COINGECKO_URL = 'https://www.coingecko.com/?utm_source=tailseek&utm_medium=referral'

export function CoingeckoLockup({ height = 20, onDark = false }: { height?: number; onDark?: boolean }) {
  return (
    <SvgXml
      height={height}
      width={Math.round((height * 1000) / 219)}
      xml={onDark ? COINGECKO_LOCKUP.onDark : COINGECKO_LOCKUP.onLight}
    />
  )
}

/** Show CoinGecko attribution alongside its data to meet the provider's credit requirement. */
export function TsCoingeckoAttribution() {
  return (
    <TsPressScale
      accessibilityLabel="Data provided by CoinGecko"
      accessibilityRole="link"
      onPress={() => {
        tapLight()
        void Linking.openURL(COINGECKO_URL)
      }}
      style={{ alignItems: 'center', alignSelf: 'center', justifyContent: 'center', minHeight: 44 }}
    >
      <View
        className="rounded-full border border-ts-line bg-ts-surface"
        style={{ alignItems: 'center', flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingVertical: 6 }}
      >
        <TsText variant="meta">Data provided by</TsText>
        <CoingeckoLockup />
      </View>
    </TsPressScale>
  )
}
