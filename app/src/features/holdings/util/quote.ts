import type { TokenMetrics, TokenQuote } from '@tailseek/sdk'

export function formatPrice(usd: number): string {
  if (!(usd > 0)) return '$0'
  if (usd >= 1) return `$${usd.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`
  return `$${usd.toFixed(Math.min(12, 2 - Math.floor(Math.log10(usd))))}`
}

export function formatChange(pct: number): string {
  const r = Math.round(pct * 10) / 10
  return `${r > 0 ? '+' : ''}${(r === 0 ? 0 : r).toFixed(1)}%`
}

export function quoteLabel(q: Pick<TokenQuote, 'change24hPct' | 'priceUsd'>): string | null {
  const parts = [
    q.priceUsd != null ? formatPrice(q.priceUsd) : null,
    q.change24hPct != null ? formatChange(q.change24hPct) : null,
  ].filter((p) => p !== null)
  return parts.length > 0 ? parts.join(' · ') : null
}

export function quoteTone(change24hPct: number | null): 'coral' | 'green' | 'plain' {
  const r = change24hPct == null ? 0 : Math.round(change24hPct * 10)
  return r > 0 ? 'green' : r < 0 ? 'coral' : 'plain'
}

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
