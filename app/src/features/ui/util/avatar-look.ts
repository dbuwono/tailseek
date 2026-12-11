import { tsHash } from './ts-hash.ts'

type Spot = readonly [x: number, y: number]

export type AvatarFace = {
  accessory: (typeof AVATAR_ACCESSORIES)[number] | null
  cheeks: boolean
  eyes: (typeof AVATAR_EYES)[number] | (typeof AVATAR_DEGEN_EYES)[number]
  look: Spot
  mouth: (typeof AVATAR_MOUTHS)[number] | (typeof AVATAR_DEGEN_MOUTHS)[number]
}

export type AvatarLook = { face: AvatarFace; from: string; glow: string; spot: Spot; to: string; tone: Spot }

export const AVATAR_EYES = ['dots', 'dots', 'dots', 'happy', 'wink'] as const
export const AVATAR_MOUTHS = ['smile', 'o', 'flat', 'grin'] as const
export const AVATAR_DEGEN_EYES = ['shades', 'laser', 'diamond', 'hypno', 'rekt'] as const
export const AVATAR_DEGEN_MOUTHS = ['tongue', 'smirk', 'gm'] as const
export const AVATAR_ACCESSORIES = ['cap', 'party'] as const
export const AVATAR_PART_FILLS = { diamond: '#F2F4F8', laser: '#FF3B30', tongue: '#FF5C7A' } as const
const LOOKS: readonly Spot[] = [
  [0, 0],
  [-2.5, 0],
  [2.5, 0],
  [-1.5, -1.5],
  [1.5, 1.5],
]

/** The grey marble of a demo person. It is not in the hashed pool, so grey always reads as demo. */
export const AVATAR_DEMO_HUE = { from: '#5C6470', glow: '#D5D9DF', to: '#8A919C' } as const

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

export function avatarLook(address: string, demo = false): AvatarLook {
  const h = tsHash(address)
  // A second hash, so the face never moves with the hue or the layout.
  const f = tsHash(`${address}|face`)
  // Salt each feature separately and discard FNV's low bits to avoid correlated choices.
  const pick = (salt: string, n: number) => (tsHash(`${address}|${salt}`) >>> 8) % n
  const slot = pick('degen', 3)
  const hat = pick('hat', 16)
  return {
    face: {
      accessory: hat === 0 ? 'party' : hat < 4 ? 'cap' : null,
      cheeks: (f >>> 12) % 2 === 0,
      eyes:
        slot === 1
          ? AVATAR_EYES[f % AVATAR_EYES.length]!
          : AVATAR_DEGEN_EYES[pick('degen-eyes', AVATAR_DEGEN_EYES.length)]!,
      look: LOOKS[(f >>> 4) % LOOKS.length]!,
      mouth:
        slot === 0
          ? AVATAR_MOUTHS[(f >>> 8) % AVATAR_MOUTHS.length]!
          : AVATAR_DEGEN_MOUTHS[pick('degen-mouth', AVATAR_DEGEN_MOUTHS.length)]!,
    },
    ...(demo ? AVATAR_DEMO_HUE : AVATAR_HUES[h % AVATAR_HUES.length]),
    ...AVATAR_SPOTS[(h >>> 8) % AVATAR_SPOTS.length],
  }
}
