import { tsHash } from './ts-hash.ts'

export const POSTER_MOTIFS = ['circle', 'arcs', 'stripes', 'grid'] as const
export type PosterMotif = (typeof POSTER_MOTIFS)[number]

/** A poster in two flat colours: the ground, the motif on it, and the type. */
export type PosterLook = { bg: string; ink: string; mark: string; motif: PosterMotif }

/** The rooms of the brief, by the start of their name in lower case: these always get the poster the brief gives them. */
export const POSTER_CAST: readonly (PosterLook & { name: string })[] = [
  { bg: '#2B1463', ink: '#FFFFFF', mark: '#19D3A2', motif: 'circle', name: 'solana jakarta' },
  { bg: '#FFD60A', ink: '#0A0B0D', mark: '#0A0B0D', motif: 'stripes', name: 'superteam id demo day' },
  { bg: '#0A0B0D', ink: '#FFFFFF', mark: '#5FE0C2', motif: 'arcs', name: 'seeker night senopati' },
]

/**
 * Colourways for every other room: eight saturated grounds that stay strong at 56 dp and stand clearly apart (grass
 * green, magenta, cobalt, orange, moss, plum red, cyan, ink navy). None repeats a cast poster, none is near the jade
 * accent, and no two neighbours in the list are close in hue.
 */
export const POSTER_WAYS = [
  { bg: '#27801B', ink: '#FFFFFF', mark: '#C9F5B8' },
  { bg: '#D6246E', ink: '#FFFFFF', mark: '#FFD6E5' },
  { bg: '#2F6FE0', ink: '#FFFFFF', mark: '#FFD60A' },
  { bg: '#F76707', ink: '#FFFFFF', mark: '#0A0B0D' },
  { bg: '#2D4A1E', ink: '#FFFFFF', mark: '#B7DB95' },
  { bg: '#9B1B4B', ink: '#FFFFFF', mark: '#FFB3C7' },
  { bg: '#0B7FA6', ink: '#FFFFFF', mark: '#0A0B0D' },
  { bg: '#14213D', ink: '#FFFFFF', mark: '#FCA311' },
] as const

/** One avalanche step (the murmur3 finalizer's first half): similar IDs then land on grounds far apart, not in a clump. */
function spread(h: number): number {
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b)
  return (h ^ (h >>> 13)) >>> 0
}

/**
 * The poster of a room. A room whose name starts with a cast name (any case, e.g. "Solana Jakarta: SCBD") gets the
 * cast poster; every other room gets a colourway and a motif from its ID, always the same for the same ID.
 */
export function posterLook(roomId: string, roomName = ''): PosterLook {
  const name = roomName.trim().toLowerCase()
  const cast = POSTER_CAST.find((c) => name.startsWith(c.name))
  if (cast) return { bg: cast.bg, ink: cast.ink, mark: cast.mark, motif: cast.motif }
  const h = spread(tsHash(roomId))
  return { ...POSTER_WAYS[h % POSTER_WAYS.length], motif: POSTER_MOTIFS[(h >>> 8) % POSTER_MOTIFS.length] }
}

/** A room's name without the seed's "DEMO ·" prefix, for places that show the DEMO tag beside it. */
export function withoutDemoPrefix(roomName: string): string {
  return roomName.replace(/^\s*demo\s*·\s*/i, '')
}

/** The name to show for a room: a demo room loses the seed's "DEMO ·" prefix, since a DEMO tag or line says it. */
export function roomTitle(room: { demo?: boolean; name: string }): string {
  return room.demo ? withoutDemoPrefix(room.name) : room.name
}

/**
 * The short name on a poster, one word a line: the part before a colon or dash, at most three words. A leading
 * "DEMO ·" is left off: the DEMO tag next to the poster says it.
 */
export function posterLines(roomName: string): string[] {
  return withoutDemoPrefix(roomName)
    .split(/:| [-–—] /)[0]
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
}

/** The poster's inner margin, as a part of its side. */
export const POSTER_PAD = 0.11

/** About how wide a word sets in the display face with the poster's tight tracking, in em: m and w are wide, i and l narrow. */
export function posterWordEm(word: string): number {
  let em = 0
  for (const c of word) {
    em += /[mwMW@%]/.test(c) ? 0.94 : /[iljI1.,:;'!|]/.test(c) ? 0.36 : /[A-Z0-9]/.test(c) ? 0.72 : 0.62
  }
  return em - 0.03 * word.length
}

/**
 * The font size of the name on a poster of `size` dp: a quarter of the poster, then a step smaller at a time until
 * the widest word fits between the margins. All the lines also stay under the motif, which fills the top half.
 */
export function posterFontSize(lines: readonly string[], size: number): number {
  const inner = size * (1 - 2 * POSTER_PAD)
  const widest = Math.max(0, ...lines.map(posterWordEm))
  let fontSize = Math.floor(Math.min(size * 0.24, (size * (1 - POSTER_PAD - 0.5)) / Math.max(1, lines.length)))
  while (fontSize > 6 && fontSize * widest > inner) fontSize -= 1
  return fontSize
}
