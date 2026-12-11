import { tsHash } from './ts-hash.ts'

export const POSTER_MOTIFS = ['circle', 'arcs', 'stripes', 'grid'] as const
export type PosterMotif = (typeof POSTER_MOTIFS)[number]

export type PosterLook = { bg: string; ink: string; mark: string; motif: PosterMotif }

export const POSTER_CAST: readonly (PosterLook & { name: string })[] = [
  { bg: '#2B1463', ink: '#FFFFFF', mark: '#19D3A2', motif: 'circle', name: 'solana jakarta' },
  { bg: '#FFD60A', ink: '#0A0B0D', mark: '#0A0B0D', motif: 'stripes', name: 'superteam id demo day' },
  { bg: '#0A0B0D', ink: '#FFFFFF', mark: '#5FE0C2', motif: 'arcs', name: 'seeker night senopati' },
]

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

/** Mix ID bits so similar room IDs do not cluster in one colour. */
function spread(h: number): number {
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b)
  return (h ^ (h >>> 13)) >>> 0
}

export function posterLook(roomId: string, roomName = ''): PosterLook {
  const name = roomName.trim().toLowerCase()
  const cast = POSTER_CAST.find((c) => name.startsWith(c.name))
  if (cast) return { bg: cast.bg, ink: cast.ink, mark: cast.mark, motif: cast.motif }
  const h = spread(tsHash(roomId))
  return { ...POSTER_WAYS[h % POSTER_WAYS.length], motif: POSTER_MOTIFS[(h >>> 8) % POSTER_MOTIFS.length] }
}

export function withoutDemoPrefix(roomName: string): string {
  return roomName.replace(/^\s*demo\s*·\s*/i, '')
}

/** Drop the demo prefix when an adjacent label already announces it. */
export function roomTitle(room: { demo?: boolean; name: string }): string {
  return room.demo ? withoutDemoPrefix(room.name) : room.name
}

export function posterLines(roomName: string): string[] {
  return withoutDemoPrefix(roomName)
    .split(/:| [-–—] /)[0]
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
}

export const POSTER_PAD = 0.11

export function posterWordEm(word: string): number {
  let em = 0
  for (const c of word) {
    em += /[mwMW@%]/.test(c) ? 0.94 : /[iljI1.,:;'!|]/.test(c) ? 0.36 : /[A-Z0-9]/.test(c) ? 0.72 : 0.62
  }
  return em - 0.03 * word.length
}

export function posterFontSize(lines: readonly string[], size: number): number {
  const inner = size * (1 - 2 * POSTER_PAD)
  const widest = Math.max(0, ...lines.map(posterWordEm))
  let fontSize = Math.floor(Math.min(size * 0.24, (size * (1 - POSTER_PAD - 0.5)) / Math.max(1, lines.length)))
  while (fontSize > 6 && fontSize * widest > inner) fontSize -= 1
  return fontSize
}
