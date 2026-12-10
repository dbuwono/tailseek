import type { FeedItem } from '@tailseek/sdk'

import { badgeLabel } from '../../card/util/card-view.ts'
import { shortDate } from '../../network/util/met-line.ts'

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

/** What the actor of a feed item did: "started holding JUP · 3d", "was at Solana Jakarta · met 4", "earned Diamond hands". */
export function feedSentence(item: FeedItem): string {
  if (item.kind === 'holding') {
    const days = Math.max(0, Math.round(item.holdDays))
    return `started holding ${item.symbol || 'a token'} · ${days === 0 ? 'today' : `${days}d`}`
  }
  if (item.kind === 'event') return `was at ${item.roomName}${item.met > 0 ? ` · met ${item.met}` : ''}`
  return `earned ${badgeLabel(item.badge)}`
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
