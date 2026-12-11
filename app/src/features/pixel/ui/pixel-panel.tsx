import type { PropsWithChildren } from 'react'
import { type StyleProp, View, type ViewStyle } from 'react-native'

import { PX } from '@/features/pixel/util/pixel-colors'

type PixelPanelProps = PropsWithChildren<{
  accent?: string
  edge?: string
  fill?: string
  glow?: string
  style?: StyleProp<ViewStyle>
}>

const E = 3

/** Use plain views to keep panel rendering cheap in lists. */
export function PixelPanel({ accent, children, edge = PX.edge, fill = PX.panel, glow, style }: PixelPanelProps) {
  return (
    <View
      style={[{ borderColor: 'transparent', borderWidth: E, boxShadow: glow ? `0 0 16px ${glow}` : undefined }, style]}
    >
      <View style={{ backgroundColor: fill, bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 }} />
      <View style={{ backgroundColor: accent ?? edge, height: E, left: 0, position: 'absolute', right: 0, top: -E }} />
      <View style={{ backgroundColor: edge, bottom: -E, height: E, left: 0, position: 'absolute', right: 0 }} />
      <View style={{ backgroundColor: edge, bottom: 0, left: -E, position: 'absolute', top: 0, width: E }} />
      <View style={{ backgroundColor: edge, bottom: 0, position: 'absolute', right: -E, top: 0, width: E }} />
      <View
        style={{ backgroundColor: `${PX.edgeLight}55`, height: 2, left: 0, position: 'absolute', right: 0, top: 0 }}
      />
      {children}
    </View>
  )
}
