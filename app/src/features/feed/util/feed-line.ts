import type { FeedItem } from '@tailseek/sdk'

import { badgeLabel } from '../../card/util/card-view.ts'
import { ellipsify } from '../../core/util/ellipsify.ts'
import { quoteLabel } from '../../holdings/util/quote.ts'
import { shortDate } from '../../network/util/met-line.ts'

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

export function feedSentence(item: FeedItem): string {
  if (item.kind === 'holding') return `started holding ${item.symbol || 'a token'}`
  if (item.kind === 'event') return `was at ${item.roomName}${item.met > 0 ? ` · met ${item.met}` : ''}`
  return `earned ${badgeLabel(item.badge)}`
}

export function actorName(actor: FeedItem['actor']): string {
  return actor.skrName ?? ellipsify(actor.address, 4)
}

export function feedPostLabel(item: FeedItem, now = new Date()): string {
  const { actor } = item
  const who = `${actorName(actor)}${actor.verified ? ', verified Seeker,' : ''}${actor.demo ? ' (demo)' : ''}`
  const price = item.kind === 'holding' && item.quote ? quoteLabel(item.quote) : null
  return [`${who} ${feedSentence(item)}`, timeAgo(item.at, now), price].filter(Boolean).join('. ')
}

export function feedSay(item: FeedItem): string {
  if (item.kind === 'holding') return `Started holding ${item.symbol || 'a token'}`
  return item.kind === 'event' ? 'Was at this room' : 'Earned a badge'
}

export function heldLine(holdDays: number): string {
  const days = Math.floor(holdDays)
  return days < 1 ? 'Held under a day' : `Held ${days}d`
}

export function eventLine(met: number, ago: string): string {
  const when = ago === 'now' ? 'just now' : /^\d+[mhd]$/.test(ago) ? `${ago} ago` : ago
  return [met > 0 ? `met ${met}` : null, when].filter(Boolean).join(' · ')
}

export function timeAgo(iso: string, now = new Date()): string {
  const ms = now.getTime() - new Date(iso).getTime()
  if (Number.isNaN(ms)) return ''
  if (ms < MIN) return 'now'
  if (ms < HOUR) return `${Math.floor(ms / MIN)}m`
  if (ms < DAY) return `${Math.floor(ms / HOUR)}h`
  if (ms < 7 * DAY) return `${Math.floor(ms / DAY)}d`
  return shortDate(iso, now)
}

/** The pages as one list. A refetch can move an item to the next page, so an id that comes again is dropped. */
export function feedItems(pages: readonly { items: FeedItem[] }[] | undefined): FeedItem[] {
  return [...new Map((pages ?? []).flatMap((p) => p.items).map((item) => [item.id, item])).values()]
}
