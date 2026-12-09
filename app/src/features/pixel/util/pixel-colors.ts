/** JS copies of the night theme colours (global.css has the same as px-* classes), for border colours and SVG fills. */
export const PX = {
  amber: '#FFB25B',
  coral: '#FF6B7A',
  cream: '#FFF1DC',
  dim: '#9A88BA',
  dusk: '#2A0F4A',
  edge: '#3B1D63',
  edgeLight: '#6A3FA0',
  gold: '#FFC27A',
  green: '#7CFF8A',
  ink: '#1B0A2E',
  lavender: '#B9A6D9',
  magenta: '#FF4F8B',
  mint: '#9FFFE0',
  night: '#0E0619',
  orange: '#FF7A2F',
  panel: '#1B0D33',
  plum: '#5B1A5E',
  raised: '#2A1547',
  sunk: '#140826',
  violet: '#8A2BE2',
} as const

/** The radial glow behind a hero or a live radar: plum core fading to the night sky. */
export const NIGHT_GLOW = `radial-gradient(circle at 50% 35%, ${PX.plum} 0%, ${PX.dusk} 45%, ${PX.night} 80%)`
