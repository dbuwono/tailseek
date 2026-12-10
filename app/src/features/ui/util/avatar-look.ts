import { tsHash } from './ts-hash.ts'

type Spot = readonly [x: number, y: number]

/** The marble of one avatar: a diagonal blend `from` → `to`, a `to` cloud at `tone`, and a `glow` highlight at `spot`. */
export type AvatarLook = { from: string; glow: string; spot: Spot; to: string; tone: Spot }

/** The grey marble of a demo person. It is not in the hashed pool, so grey always reads as demo. */
export const AVATAR_DEMO_HUE = { from: '#5C6470', glow: '#D5D9DF', to: '#8A919C' } as const

/** Hue triples that blend well. The first five are the cast of the brief (coral, amber, violet, teal, ice). */
export const AVATAR_HUES = [
  { from: '#F2634F', glow: '#FFD3B5', to: '#FF9E7A' },
  { from: '#DE8500', glow: '#FFE7A3', to: '#F5B82E' },
  { from: '#7C4DDB', glow: '#F0B6E8', to: '#B79CF2' },
  { from: '#0E9C8F', glow: '#C9F2E1', to: '#5FD4B0' },
  { from: '#2F6FE0', glow: '#C8EEFF', to: '#5CC4F5' },
  { from: '#D6336C', glow: '#FFD6E5', to: '#F783AC' },
  { from: '#3B5BDB', glow: '#D0DAFF', to: '#748FFC' },
  { from: '#2F9E44', glow: '#D3F9D8', to: '#69DB7C' },
  { from: '#0C8599', glow: '#C5F6FA', to: '#3BC9DB' },
  { from: '#E8590C', glow: '#FFE0B8', to: '#FF922B' },
  { from: '#9C36B5', glow: '#F3D9FA', to: '#DA77F2' },
] as const

/** Where the highlight and the cloud sit, as fractions of the orb: the six layouts of the mockup. */
export const AVATAR_SPOTS: readonly { spot: Spot; tone: Spot }[] = [
  { spot: [0.2, 0.25], tone: [0.8, 0.8] },
  { spot: [0.75, 0.2], tone: [0.25, 0.85] },
  { spot: [0.3, 0.75], tone: [0.8, 0.25] },
  { spot: [0.7, 0.7], tone: [0.2, 0.2] },
  { spot: [0.25, 0.7], tone: [0.75, 0.2] },
  { spot: [0.7, 0.3], tone: [0.3, 0.8] },
]

/** The marble of an address: always the same for the same address. A demo person is grey, in the layout of the address. */
export function avatarLook(address: string, demo = false): AvatarLook {
  const h = tsHash(address)
  return {
    ...(demo ? AVATAR_DEMO_HUE : AVATAR_HUES[h % AVATAR_HUES.length]),
    ...AVATAR_SPOTS[(h >>> 8) % AVATAR_SPOTS.length],
  }
}
