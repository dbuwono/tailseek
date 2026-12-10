import { tsHash } from './ts-hash.ts'

export const POSTER_MOTIFS = ['circle', 'arcs', 'stripes', 'grid'] as const
export type PosterMotif = (typeof POSTER_MOTIFS)[number]

/** A poster in two flat colours: the ground, the motif on it, and the type. */
export type PosterLook = { bg: string; ink: string; mark: string; motif: PosterMotif }

/** The rooms of the brief, by the start of their name in lower case: these always get the poster the brief gives them. */
export const POSTER_CAST: readonly (PosterLook & { name: string })[] = [
  { bg: '#2B1463', ink: '#FFFFFF', mark: '#19D3A2', motif: 'circle', name: 'solana jakarta' },
  { bg: '#FFD60A', ink: '#0A0B0D', mark: '#0A0B0D', motif: 'stripes', name: 'superteam id demo day' },
  { bg: '#0A0B0D', ink: '#FFFFFF', mark: '#8FD8FF', motif: 'arcs', name: 'seeker night senopati' },
]

/** Colourways for every other room: a saturated ground that stays strong at 56 dp. None repeats a cast poster. */
export const POSTER_WAYS = [
  { bg: '#F2634F', ink: '#FFFFFF', mark: '#FFD3B5' },
  { bg: '#0B7A3D', ink: '#FFFFFF', mark: '#B8F5C9' },
  { bg: '#2F6FE0', ink: '#FFFFFF', mark: '#FFD60A' },
  { bg: '#0E9C8F', ink: '#FFFFFF', mark: '#0A0B0D' },
  { bg: '#D6246E', ink: '#FFFFFF', mark: '#FFD6E5' },
  { bg: '#F76707', ink: '#FFFFFF', mark: '#0A0B0D' },
  { bg: '#4338CA', ink: '#FFFFFF', mark: '#8FD8FF' },
] as const

/**
 * The poster of a room. A room whose name starts with a cast name (any case, e.g. "Solana Jakarta: SCBD") gets the
 * cast poster; every other room gets a colourway and a motif from its ID, always the same for the same ID.
 */
export function posterLook(roomId: string, roomName = ''): PosterLook {
  const name = roomName.trim().toLowerCase()
  const cast = POSTER_CAST.find((c) => name.startsWith(c.name))
  if (cast) return { bg: cast.bg, ink: cast.ink, mark: cast.mark, motif: cast.motif }
  const h = tsHash(roomId)
  return { ...POSTER_WAYS[h % POSTER_WAYS.length], motif: POSTER_MOTIFS[(h >>> 8) % POSTER_MOTIFS.length] }
}

/** The short name on a poster, one word a line: the part before a colon or dash, at most three words. */
export function posterLines(roomName: string): string[] {
  return roomName
    .split(/:| [-–—] /)[0]
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
}
