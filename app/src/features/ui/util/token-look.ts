import { tsHash } from './ts-hash.ts'

/** Bright, apart hues for a token's halo and monogram; none near the jade accent, which means live. */
export const TOKEN_TINTS = [
  '#F7931A',
  '#E8467C',
  '#3E7BFA',
  '#9B51E0',
  '#D97706',
  '#E5484D',
  '#5B5BD6',
  '#C2298A',
] as const

/** A token's own colour, always the same for the same ticker. */
export function tokenTint(symbol: string): string {
  return TOKEN_TINTS[tsHash(symbol.toUpperCase()) % TOKEN_TINTS.length]
}

/** The letter on a coin with no logo: the first letter or digit of the ticker, "?" when it has none. */
export function tokenMonogram(symbol: string): string {
  return symbol.match(/[\p{L}\p{N}]/u)?.[0].toUpperCase() ?? '?'
}
