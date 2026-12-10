import type { FeedItem } from '@tailseek/sdk'

import { badgeLabel } from '../../card/util/card-view.ts'
import { ellipsify } from '../../core/util/ellipsify.ts'
import { quoteLabel } from '../../holdings/util/quote.ts'
import { shortDate } from '../../network/util/met-line.ts'

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

/** What the actor of a feed item did: "started holding JUP", "was at Solana Jakarta · met 4", "earned Diamond hands". */
export function feedSentence(item: FeedItem): string {
  if (item.kind === 'holding') return `started holding ${item.symbol || 'a token'}`
  if (item.kind === 'event') return `was at ${item.roomName}${item.met > 0 ? ` · met ${item.met}` : ''}`
  return `earned ${badgeLabel(item.badge)}`
}

/** The name a post shows: the .skr name, or the address cut short. */
export function actorName(actor: FeedItem['actor']): string {
  return actor.skrName ?? ellipsify(actor.address, 4)
}

/**
 * What a screen reader says for a post, in one go: who (with "verified Seeker" and "demo"), what they did, how long
 * ago, and the price with its change for a token. A part that is missing is left out.
 */
export function feedPostLabel(item: FeedItem, now = new Date()): string {
  const { actor } = item
  const who = `${actorName(actor)}${actor.verified ? ', verified Seeker,' : ''}${actor.demo ? ' (demo)' : ''}`
  const price = item.kind === 'holding' && item.quote ? quoteLabel(item.quote) : null
  return [`${who} ${feedSentence(item)}`, timeAgo(item.at, now), price].filter(Boolean).join('. ')
}

/** The line of a post above its card: "Started holding JUP", "Was at this room", "Earned a badge". */
export function feedSay(item: FeedItem): string {
  if (item.kind === 'holding') return `Started holding ${item.symbol || 'a token'}`
  return item.kind === 'event' ? 'Was at this room' : 'Earned a badge'
}

/** How long a token is held, for the token card: "Held 3d"; under a day, "Held under a day". */
export function heldLine(holdDays: number): string {
  const days = Math.floor(holdDays)
  return days < 1 ? 'Held under a day' : `Held ${days}d`
}

/** The line under a room name: "met 4 · 3h ago". A zero met count is left out; a short date stands without "ago". */
export function eventLine(met: number, ago: string): string {
  const when = ago === 'now' ? 'just now' : /^\d+[mhd]$/.test(ago) ? `${ago} ago` : ago
  return [met > 0 ? `met ${met}` : null, when].filter(Boolean).join(' · ')
}

/** "now", "5m", "3h", "2d", then the short date from a week on; empty for a time that does not parse. */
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
