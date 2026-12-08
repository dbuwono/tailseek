export type PixelPath = { d: string; fill: string }

/** One SVG path per colour: neighbouring cells of a colour share a path, so no hairline seams show between them. */
export function gridToPaths(grid: readonly string[], palette: Record<string, string>): PixelPath[] {
  const byChar = new Map<string, string>()
  grid.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x]
      if (ch !== '.' && palette[ch]) byChar.set(ch, (byChar.get(ch) ?? '') + `M${x} ${y}h1v1h-1z`)
    }
  })
  return [...byChar].map(([ch, d]) => ({ d, fill: palette[ch] }))
}

/** Joins glyphs side by side with one empty column between them (for the pixel-serif wordmark). */
export function joinGlyphs(glyphs: readonly (readonly string[])[]): string[] {
  const rows = Math.max(...glyphs.map((g) => g.length))
  return Array.from({ length: rows }, (_, y) => glyphs.map((g) => g[y] ?? '.'.repeat(g[0].length)).join('.'))
}
