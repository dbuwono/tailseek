import type { ChartRange, TokenMarket } from '@tailseek/sdk'

export type ChartPoint = readonly [number, number]

export const CHART_RANGE_LABELS: Record<ChartRange, string> = { '24h': '24H', '7d': '7D', '30d': '30D', '1y': '1Y' }

/** `pad` keeps the line and the scrub dot from being cut at the top and bottom. */
export function chartXY(points: readonly ChartPoint[], width: number, height: number, pad = 8) {
  const t0 = points[0]?.[0] ?? 0
  const span = (points.at(-1)?.[0] ?? 0) - t0
  let low = Infinity
  let high = -Infinity
  for (const [, usd] of points) {
    low = Math.min(low, usd)
    high = Math.max(high, usd)
  }
  const rise = high - low
  return {
    xs: points.map(([at]) => (span > 0 ? ((at - t0) / span) * width : width / 2)),
    ys: points.map(([, usd]) => (rise > 0 ? pad + (1 - (usd - low) / rise) * (height - 2 * pad) : height / 2)),
  }
}

const n = (value: number) => Math.round(value * 10) / 10

/** Control points level with their ends: the curve never swings past a price that was not there. */
export function linePath(xs: readonly number[], ys: readonly number[]): string {
  if (xs.length === 0) return ''
  let d = `M${n(xs[0])} ${n(ys[0])}`
  for (let i = 1; i < xs.length; i++) {
    const mid = n((xs[i - 1] + xs[i]) / 2)
    d += `C${mid} ${n(ys[i - 1])} ${mid} ${n(ys[i])} ${n(xs[i])} ${n(ys[i])}`
  }
  return d
}

export function areaPath(line: string, xs: readonly number[], height: number): string {
  return line ? `${line}L${n(xs.at(-1) ?? 0)} ${height}L${n(xs[0])} ${height}Z` : ''
}

export function nearestIndex(xs: readonly number[], x: number): number {
  let lo = 0
  let hi = xs.length - 1
  if (hi < 0) return -1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (xs[mid] <= x) lo = mid
    else hi = mid
  }
  return x - xs[lo] <= xs[hi] - x ? lo : hi
}

/** Null without two points: one price is not a change. */
export function seriesChangePct(points: readonly ChartPoint[], index = points.length - 1): number | null {
  const first = points[0]?.[1]
  const at = points[index]?.[1]
  return points.length < 2 || !first || at === undefined ? null : ((at - first) / first) * 100
}

const MARKET_CHANGE = { '24h': 'change24hPct', '7d': 'change7dPct', '30d': 'change30dPct' } as const

type RangeChanges = Pick<TokenMarket, (typeof MARKET_CHANGE)[keyof typeof MARKET_CHANGE]>

/** The market's own figure for a range it reports, so the headline matches the market tiles; else the line's. */
export function headlineChangePct(
  range: ChartRange,
  market: RangeChanges | null,
  points: readonly ChartPoint[],
): number | null {
  const field = range === '1y' ? null : MARKET_CHANGE[range]
  return (field ? market?.[field] : null) ?? seriesChangePct(points)
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const two = (value: number) => String(value).padStart(2, '0')

export function scrubDate(ms: number, range: ChartRange): string {
  const d = new Date(ms)
  const time = `${two(d.getHours())}:${two(d.getMinutes())}`
  const day = `${d.getDate()} ${MONTHS[d.getMonth()]}`
  return range === '24h' ? time : range === '1y' ? `${day} ${d.getFullYear()}` : `${day}, ${time}`
}
