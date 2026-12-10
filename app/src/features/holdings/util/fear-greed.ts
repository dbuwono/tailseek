const BANDS = ['Extreme fear', 'Fear', 'Neutral', 'Greed', 'Extreme greed'] as const

/** The fifth of the 0–100 Fear & Greed scale a value falls in: its place on the 5-part bar and its name. */
export function fearGreedBand(value: number): { index: number; label: (typeof BANDS)[number] } {
  const index = Math.min(4, Math.max(0, Math.floor(value / 20)))
  return { index, label: BANDS[index] }
}
