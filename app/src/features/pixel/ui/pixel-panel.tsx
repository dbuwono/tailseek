import type { PropsWithChildren } from 'react'
import { type StyleProp, View, type ViewStyle } from 'react-native'

import { PX } from '@/features/pixel/util/pixel-colors'

type PixelPanelProps = PropsWithChildren<{
  /** Colour of the top edge, for toasts (green met, gold wave, coral error). */
  accent?: string
  /** Edge colour, e.g. amber for focus or coral for an error. */
  edge?: string
  fill?: string
  /** Soft glow around the panel, for the one thing that matters now. */
  glow?: string
  style?: StyleProp<ViewStyle>
}>

const E = 3

/**
 * The base surface of the night theme: a dark glass panel with a 3 dp pixel edge, square notched corners and a faint
 * lit top line. The edge is four strips that stop short of the corners, so the corners stay see-through on any
 * background (like the tab bar's `Notched`). Plain Views, no SVG, so it is cheap in lists.
 */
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
