import type { TopToken } from '@tailseek/sdk'

import { formatPrice } from '../../holdings/util/quote.ts'

export function eventsLabel(events: number): string {
  return `${events} ${events === 1 ? 'event' : 'events'}`
}

export function holdersLabel(holders: number): string {
  return `${holders} ${holders === 1 ? 'holder' : 'holders'}`
}

export function heldLine({ events, holders }: Pick<TopToken, 'events' | 'holders'>): string {
  return `${holdersLabel(holders)} · ${eventsLabel(events)}`
}

export function topCardLabel(rank: number, token: Pick<TopToken, 'events' | 'holders' | 'quote' | 'symbol'>): string {
  const [symbol, ...rest] = topTokenLabel(token).split(', ')
  return [`Number ${rank}`, symbol, holdersLabel(token.holders), ...rest].join(', ')
}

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
