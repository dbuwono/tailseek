import { tsHash } from './ts-hash.ts'

export const POSTER_MOTIFS = ['circle', 'arcs', 'stripes', 'grid'] as const
export type PosterMotif = (typeof POSTER_MOTIFS)[number]

/** A poster in two flat colours: the ground, the motif on it, and the type. */
export type PosterLook = { bg: string; ink: string; mark: string; motif: PosterMotif }

/** Colourways that stay strong at 56 dp. The first three are the rooms of the brief. */
export const POSTER_WAYS = [
  { bg: '#2B1463', ink: '#FFFFFF', mark: '#19D3A2' },
  { bg: '#FFD60A', ink: '#0A0B0D', mark: '#0A0B0D' },
  { bg: '#0A0B0D', ink: '#FFFFFF', mark: '#8FD8FF' },
  { bg: '#F2634F', ink: '#FFFFFF', mark: '#FFD3B5' },
  { bg: '#0B7A3D', ink: '#FFFFFF', mark: '#C9F2E1' },
  { bg: '#2F6FE0', ink: '#FFFFFF', mark: '#FFD60A' },
  { bg: '#F3EBDD', ink: '#0A0B0D', mark: '#C8323A' },
  { bg: '#0E9C8F', ink: '#FFFFFF', mark: '#0A0B0D' },
] as const

/** The poster of a room: always the same for the same room ID. */
export function posterLook(roomId: string): PosterLook {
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
