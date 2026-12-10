import type { TopToken } from '@tailseek/sdk'

import { formatPrice } from '../../holdings/util/quote.ts'

/** "5 events", "1 event". */
export function eventsLabel(events: number): string {
  return `${events} ${events === 1 ? 'event' : 'events'}`
}

/** "16 holders", "1 holder". */
export function holdersLabel(holders: number): string {
  return `${holders} ${holders === 1 ? 'holder' : 'holders'}`
}

/** The grey line of a hero card: "16 holders · 4 events". */
export function heldLine({ events, holders }: Pick<TopToken, 'events' | 'holders'>): string {
  return `${holdersLabel(holders)} · ${eventsLabel(events)}`
}

/** What a screen reader says for a hero card: its rank and its holders, then the row label ("Number 1, BONK, 16 holders, held at 4 events, …"). */
export function topCardLabel(rank: number, token: Pick<TopToken, 'events' | 'holders' | 'quote' | 'symbol'>): string {
  const [symbol, ...rest] = topTokenLabel(token).split(', ')
  return [`Number ${rank}`, symbol, holdersLabel(token.holders), ...rest].join(', ')
}

/**
 * What a screen reader says for one row: "JUP, held at 5 events, $1.23, up 3.2% in 24 hours". Zero events (a trending token no
 * room holds) and a part CoinGecko does not know are left out. The change follows the chip: one decimal, and "no change" when it rounds to zero.
 */
export function topTokenLabel({ events, quote, symbol }: Pick<TopToken, 'events' | 'quote' | 'symbol'>): string {
  const parts = [symbol || 'Unknown token']
  if (events > 0) parts.push(`held at ${eventsLabel(events)}`)
  if (quote?.priceUsd != null) parts.push(formatPrice(quote.priceUsd))
  if (quote?.change24hPct != null) {
    const r = Math.round(quote.change24hPct * 10) / 10
    parts.push(r === 0 ? 'no change in 24 hours' : `${r > 0 ? 'up' : 'down'} ${Math.abs(r).toFixed(1)}% in 24 hours`)
  }
  return parts.join(', ')
}
