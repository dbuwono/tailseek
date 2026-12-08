/** JS copies of the pixel theme colours, for the places a class cannot reach (border colours, SVG fills). */
export const PX = {
  body: '#2456B8',
  check: '#1D9BF0',
  cream: '#FFE7A8',
  frame: '#86BFF0',
  frameDark: '#5B97CF',
  frameLight: '#B9DDFB',
  gold: '#FFC94A',
  ink: '#14213D',
  led: '#7CFF8A',
  mist: '#DCE8F5',
  navy: '#10224A',
  navyDeep: '#0B1324',
  paper: '#FFF6E5',
} as const

/** A raised block: face colour, lit top-left edge, shaded bottom-right edge. */
export type PixelTone = { dark: string; face: string; light: string }

export const PIXEL_TONES = {
  check: { dark: '#1279B8', face: '#1D9BF0', light: '#7CC7F7' },
  coral: { dark: '#C04E42', face: '#F07D6B', light: '#FFB3A6' },
  frame: { dark: PX.frameDark, face: PX.frame, light: PX.frameLight },
  green: { dark: '#3E9A48', face: '#6CCB6F', light: '#A8EBA6' },
  orange: { dark: '#C46F25', face: '#F7A24B', light: '#FFD08A' },
  slate: { dark: '#8EA6BF', face: '#C7D7E8', light: '#EEF4FA' },
} as const satisfies Record<string, PixelTone>

export type PixelToneName = keyof typeof PIXEL_TONES
