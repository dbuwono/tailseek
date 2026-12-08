import type { PropsWithChildren } from 'react'
import { type StyleProp, View, type ViewStyle } from 'react-native'

import { PX, type PixelTone } from '@/features/pixel/util/pixel-colors'

type PixelBevelProps = PropsWithChildren<{
  /** Edge width in dp; one "pixel" of the 8-bit look. */
  edge?: number
  /** Colour behind the block, painted into the four corners so the outline reads as notched. */
  notch?: string
  pressed?: boolean
  style?: StyleProp<ViewStyle>
  tone: PixelTone
}>

/**
 * The one primitive of the pixel look: an ink outline with notched corners around a face with a lit and a shaded
 * edge. Pressed swaps the edges, so the block looks pushed in. Plain Views, no SVG, so it is cheap in lists.
 */
export function PixelBevel({ children, edge = 3, notch = PX.body, pressed, style, tone }: PixelBevelProps) {
  const lit = pressed ? tone.dark : tone.light
  const shade = pressed ? tone.light : tone.dark
  const corner = { backgroundColor: notch, height: edge, position: 'absolute', width: edge } as const

  return (
    <View style={[{ backgroundColor: PX.ink, padding: edge }, style]}>
      <View
        style={{
          backgroundColor: tone.face,
          borderBottomColor: shade,
          borderBottomWidth: edge,
          borderLeftColor: lit,
          borderLeftWidth: edge,
          borderRightColor: shade,
          borderRightWidth: edge,
          borderTopColor: lit,
          borderTopWidth: edge,
          flexGrow: 1,
        }}
      >
        {children}
      </View>
      <View style={[corner, { left: 0, top: 0 }]} />
      <View style={[corner, { right: 0, top: 0 }]} />
      <View style={[corner, { bottom: 0, left: 0 }]} />
      <View style={[corner, { bottom: 0, right: 0 }]} />
    </View>
  )
}
