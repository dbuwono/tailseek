import { useMemo } from 'react'
import Svg, { Path } from 'react-native-svg'

import {
  LOGO_ORB,
  LOGO_ORB_PALETTE,
  PIXEL_ICONS,
  type PixelIconName,
  SERIF_GLYPHS,
  TALI_ICON,
  TALI_PALETTE,
  VERIFIED_SEAL,
  VERIFIED_SEAL_PALETTE,
} from '@/features/pixel/util/pixel-art'
import { PX } from '@/features/pixel/util/pixel-colors'
import { gridToPaths, joinGlyphs } from '@/features/pixel/util/pixel-grid'

type PixelArtProps = {
  accessibilityLabel?: string
  grid: readonly string[]
  palette: Record<string, string>
  /** Size of one cell in dp. */
  scale: number
}

/** Draws a pixel grid as SVG. SVG, so keep it out of long list rows (see mobile conventions). */
export function PixelArt({ accessibilityLabel, grid, palette, scale }: PixelArtProps) {
  const paths = useMemo(() => gridToPaths(grid, palette), [grid, palette])
  const w = Math.max(...grid.map((r) => r.length))
  const h = grid.length
  return (
    <Svg
      accessibilityElementsHidden={!accessibilityLabel}
      accessibilityLabel={accessibilityLabel}
      height={h * scale}
      viewBox={`0 0 ${w} ${h}`}
      width={w * scale}
    >
      {paths.map((p) => (
        <Path d={p.d} fill={p.fill} key={p.fill} />
      ))}
    </Svg>
  )
}

/** The Tailseek mark: the radar orb. 32 cells across. */
export function PixelLogo({ size = 32 }: { size?: number }) {
  return <PixelArt accessibilityLabel="Tailseek" grid={LOGO_ORB} palette={LOGO_ORB_PALETTE} scale={size / 32} />
}

/** Tali, the snow leopard, head only. 24 cells across. */
export function TaliIcon({ size = 48 }: { size?: number }) {
  return <PixelArt grid={TALI_ICON} palette={TALI_PALETTE} scale={size / 24} />
}

const WORDMARK = joinGlyphs([...'TAILSEEK'].map((c) => SERIF_GLYPHS[c]))

/** TAILSEEK in the pixel serif: 59 cells across, so scale 5 fits a phone. */
export function PixelWordmark({ color = PX.cream, scale = 3 }: { color?: string; scale?: number }) {
  return <PixelArt accessibilityLabel="Tailseek" grid={WORDMARK} palette={{ '#': color }} scale={scale} />
}

export function PixelIcon({
  color = PX.cream,
  name,
  scale = 2,
}: {
  color?: string
  name: PixelIconName
  scale?: number
}) {
  return <PixelArt grid={PIXEL_ICONS[name]} palette={{ '#': color }} scale={scale} />
}

/** The verified seal beside a Genesis Token holder's name. 22 dp. */
export function VerifiedSeal() {
  return (
    <PixelArt accessibilityLabel="Verified Seeker" grid={VERIFIED_SEAL} palette={VERIFIED_SEAL_PALETTE} scale={2} />
  )
}
