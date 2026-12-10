/** JS copies of the v3 light tokens (global.css has the same as ts-* classes), for inline styles and SVG fills. */
export const TS = {
  accent: '#0B7A65',
  /** The label colour on the soft wash. */
  accentInk: '#086352',
  /** The accent on a dark ground: the share images, the scanner, the blip on the black tab capsule. */
  accentOn: '#5FE0C2',
  accentSoft: '#DDF5EE',
  bg: '#F6F7F6',
  bronze: '#B0703C',
  down: '#C8323A',
  downSoft: '#FBE9EA',
  fill: '#EDF0EE',
  fill2: '#E2E6E4',
  glass: 'rgba(255,255,255,0.98)',
  gold: '#D4A017',
  line: 'rgba(10,11,13,0.08)',
  primary: '#0A0B0D',
  silver: '#9AA1AC',
  surface: '#FFFFFF',
  tabOn: 'rgba(10,11,13,0.06)',
  text: '#0A0B0D',
  text2: '#59625E',
  text3: '#88918D',
  up: '#3D7A0B',
  upSoft: '#E7F3DB',
} as const

/** The soft shadow of an embedded card. */
export const TS_CARD_SHADOW = '0 1px 2px rgba(10,11,13,0.04), 0 4px 12px rgba(10,11,13,0.05)'
/** The shadow under the floating tab bar: a wide soft one and a tight one, so the bar reads as lifted off the list. */
export const TS_GLASS_SHADOW = '0 8px 24px rgba(10,11,13,0.12), 0 1px 3px rgba(10,11,13,0.08)'
/** The page gutter of the v3 screens in dp. */
export const TS_GUTTER = 20
