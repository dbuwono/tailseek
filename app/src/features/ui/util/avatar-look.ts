import { tsHash } from './ts-hash.ts'

type Spot = readonly [x: number, y: number]

/** The face drawn on the orb: which eyes, where they look (in a 100-unit box), which mouth, and whether it blushes. */
export type AvatarFace = {
  cheeks: boolean
  eyes: (typeof AVATAR_EYES)[number]
  look: Spot
  mouth: (typeof AVATAR_MOUTHS)[number]
}

/**
 * The marble of one avatar: a diagonal blend `from` → `to`, a `to` cloud at `tone`, and a `glow` highlight at `spot`,
 * with a `face` on top.
 */
export type AvatarLook = { face: AvatarFace; from: string; glow: string; spot: Spot; to: string; tone: Spot }

export const AVATAR_EYES = ['dots', 'dots', 'dots', 'happy', 'wink'] as const
export const AVATAR_MOUTHS = ['smile', 'o', 'flat', 'grin'] as const
const LOOKS: readonly Spot[] = [
  [0, 0],
  [-2.5, 0],
  [2.5, 0],
  [-1.5, -1.5],
  [1.5, 1.5],
]

/** The grey marble of a demo person. It is not in the hashed pool, so grey always reads as demo. */
export const AVATAR_DEMO_HUE = { from: '#5C6470', glow: '#D5D9DF', to: '#8A919C' } as const

/**
 * Hue triples that blend well and stand clearly apart from each other: coral, cyan, amber, violet, lime, ice blue,
 * rose, green, indigo, magenta. There is no orange: it read as coral or amber, and no teal or mint: jade is the accent,
 * and a person must not look like a live sign. No two neighbours in the list are close in hue.
 */
export const AVATAR_HUES = [
  { from: '#F2634F', glow: '#FFD3B5', to: '#FF9E7A' },
  { from: '#0B7FA6', glow: '#C5F1FA', to: '#4DBCE6' },
  { from: '#DE8500', glow: '#FFE7A3', to: '#F5B82E' },
  { from: '#7C4DDB', glow: '#F0B6E8', to: '#B79CF2' },
  { from: '#5C940D', glow: '#E9FAC8', to: '#A9E34B' },
  { from: '#2F6FE0', glow: '#C8EEFF', to: '#5CC4F5' },
  { from: '#E64980', glow: '#FFE3EC', to: '#FAA2C1' },
  { from: '#2F9E44', glow: '#D3F9D8', to: '#8CE99A' },
  { from: '#364FC7', glow: '#DBE4FF', to: '#748FFC' },
  { from: '#AE3EC9', glow: '#F8E0FC', to: '#E599F7' },
] as const

/** Where the highlight and the cloud sit, as fractions of the orb: the six layouts of the mockup and two across the middle. */
export const AVATAR_SPOTS: readonly { spot: Spot; tone: Spot }[] = [
  { spot: [0.2, 0.25], tone: [0.8, 0.8] },
  { spot: [0.75, 0.2], tone: [0.25, 0.85] },
  { spot: [0.3, 0.75], tone: [0.8, 0.25] },
  { spot: [0.7, 0.7], tone: [0.2, 0.2] },
  { spot: [0.25, 0.7], tone: [0.75, 0.2] },
  { spot: [0.7, 0.3], tone: [0.3, 0.8] },
  { spot: [0.5, 0.18], tone: [0.5, 0.88] },
  { spot: [0.18, 0.5], tone: [0.88, 0.5] },
]

/** The marble and face of an address: always the same for the same address. A demo person is grey, in the layout of the address. */
export function avatarLook(address: string, demo = false): AvatarLook {
  const h = tsHash(address)
  // A second hash, so the face never moves with the hue or the layout.
  const f = tsHash(`${address}|face`)
  return {
    face: {
      cheeks: (f >>> 12) % 2 === 0,
      eyes: AVATAR_EYES[f % AVATAR_EYES.length]!,
      look: LOOKS[(f >>> 4) % LOOKS.length]!,
      mouth: AVATAR_MOUTHS[(f >>> 8) % AVATAR_MOUTHS.length]!,
    },
    ...(demo ? AVATAR_DEMO_HUE : AVATAR_HUES[h % AVATAR_HUES.length]),
    ...AVATAR_SPOTS[(h >>> 8) % AVATAR_SPOTS.length],
  }
}
