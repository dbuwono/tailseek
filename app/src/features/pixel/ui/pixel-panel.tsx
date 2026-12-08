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
  /** Colour behind the panel, painted into the corners so the edge reads as notched. */
  notch?: string
  style?: StyleProp<ViewStyle>
}>

const E = 3

/**
 * The base surface of the night theme: a dark glass panel with a 3 dp pixel edge, square notched corners and a faint
 * lit top line. Plain Views, no SVG, so it is cheap in lists.
 */
export function PixelPanel({
  accent,
  children,
  edge = PX.edge,
  fill = PX.panel,
  glow,
  notch = PX.night,
  style,
}: PixelPanelProps) {
  const corner = { backgroundColor: notch, height: E, position: 'absolute', width: E } as const
  return (
    <View
      style={[
        {
          backgroundColor: fill,
          borderBottomColor: edge,
          borderColor: edge,
          borderTopColor: accent ?? edge,
          borderWidth: E,
          boxShadow: glow ? `0 0 16px ${glow}` : undefined,
        },
        style,
      ]}
    >
      <View
        style={{ backgroundColor: `${PX.edgeLight}55`, height: 2, left: 0, position: 'absolute', right: 0, top: 0 }}
      />
      {children}
      <View style={[corner, { left: -E, top: -E }]} />
      <View style={[corner, { right: -E, top: -E }]} />
      <View style={[corner, { bottom: -E, left: -E }]} />
      <View style={[corner, { bottom: -E, right: -E }]} />
    </View>
  )
}
