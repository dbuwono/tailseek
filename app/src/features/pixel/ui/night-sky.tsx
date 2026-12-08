import type { PropsWithChildren } from 'react'
import { type StyleProp, View, type ViewStyle } from 'react-native'

import { NIGHT_GLOW, PX } from '@/features/pixel/util/pixel-colors'

/** The screen background of the night theme: the dark sky with one plum glow behind the top of the screen. */
export function NightSky({ children, style }: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  return <View style={[{ backgroundColor: PX.night, backgroundImage: NIGHT_GLOW, flex: 1 }, style]}>{children}</View>
}
