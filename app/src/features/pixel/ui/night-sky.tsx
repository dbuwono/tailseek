import type { PropsWithChildren } from 'react'
import { type StyleProp, View, type ViewStyle } from 'react-native'

import { NIGHT_GLOW, PX } from '@/features/pixel/util/pixel-colors'
import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'

/**
 * The screen background of the night theme: the dark sky with one plum glow behind the top of the screen. In the tabs
 * the screen ends above the floating tab bar, with plain night behind the bar; the inner view keeps overlays (a
 * floating sheet) above the bar too.
 */
export function NightSky({ children, style }: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  return (
    <View style={{ backgroundColor: PX.night, flex: 1, paddingBottom: useTabBarSpace() }}>
      <View style={[{ backgroundImage: NIGHT_GLOW, flex: 1 }, style]}>{children}</View>
    </View>
  )
}
