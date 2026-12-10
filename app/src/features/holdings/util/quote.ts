import type { TokenMetrics, TokenQuote } from '@tailseek/sdk'

/** "$1,234.56" from 1 up; three significant digits below 1 ("$0.0000123"). */
export function formatPrice(usd: number): string {
  if (!(usd > 0)) return '$0'
  if (usd >= 1) return `$${usd.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`
  return `$${usd.toFixed(Math.min(12, 2 - Math.floor(Math.log10(usd))))}`
}

/** "+3.2%", "-0.5%", "0.0%": one decimal, and no sign on a change that rounds to zero. */
export function formatChange(pct: number): string {
  const r = Math.round(pct * 10) / 10
  return `${r > 0 ? '+' : ''}${(r === 0 ? 0 : r).toFixed(1)}%`
}

/** The text of a quote chip: "$1.23 · +3.2%". A part CoinGecko does not know is left out; null with neither. */
export function quoteLabel(q: Pick<TokenQuote, 'change24hPct' | 'priceUsd'>): string | null {
  const parts = [
    q.priceUsd != null ? formatPrice(q.priceUsd) : null,
    q.change24hPct != null ? formatChange(q.change24hPct) : null,
  ].filter((p) => p !== null)
  return parts.length > 0 ? parts.join(' · ') : null
}

/** Green for a rise, coral for a fall, plain when flat or unknown. It follows the change as the chip shows it. */
export function quoteTone(change24hPct: number | null): 'coral' | 'green' | 'plain' {
  const r = change24hPct == null ? 0 : Math.round(change24hPct * 10)
  return r > 0 ? 'green' : r < 0 ? 'coral' : 'plain'
}

/**
 * The symbols of the given mints, in their order: from the card first, then from the quotes. A mint that neither
 * names is left out.
 */
export function symbolsOf(
  mints: readonly string[],
  holdings: readonly Partial<TokenMetrics>[],
  quotes: readonly Pick<TokenQuote, 'symbol' | 'token'>[],
): string[] {
  const names = new Map<string, string>()
  for (const q of quotes) if (q.symbol) names.set(q.token, q.symbol)
  for (const h of holdings) if (h.token && h.symbol) names.set(h.token, h.symbol)
  return mints.map((m) => names.get(m)).filter((s) => s !== undefined)
}
