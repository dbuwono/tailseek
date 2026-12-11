import type { DmMessage } from '@tailseek/sdk'

import { feedDay } from '../../feed/util/feed-sections.ts'
import { shortDate } from '../../network/util/met-line.ts'

/** Messages of one sender this close together share a group: tighter spacing, one time under the last. */
const GROUP_MS = 2 * 60_000

/**
 * A message you sent that the server has not stored yet. `after` is the newest server id in the thread when it went
 * out, so it stays above anything that comes later. `failure` is null while on its way; `retry` when the same send may
 * still work (no connection, the server busy, the session gone); `final` when it never will (the text refused, the
 * chat closed).
 */
export type Outgoing = { after: number; at: string; clientId: string; failure: 'final' | 'retry' | null; text: string }

export type OutboxAction =
  | { message: Omit<Outgoing, 'failure'>; type: 'send' }
  | { clientId: string; type: 'confirm' | 'dismiss' }
  | { clientId: string; failure: 'final' | 'retry'; type: 'fail' }
  | { after: number; clientId: string; type: 'retry' }
  | { stored: ReadonlySet<string>; type: 'prune' }

/**
 * The outbox of one thread after `action`. A send joins the end; a confirm or a dismiss leaves; a fail marks it; a
 * retry clears the mark and moves it after the newest message; a prune drops what the server already holds (a send
 * whose answer was lost). It gives back the same list when nothing changes.
 */
export function outbox(list: readonly Outgoing[], action: OutboxAction): readonly Outgoing[] {
  switch (action.type) {
    case 'send':
      return [...list, { ...action.message, failure: null }]
    case 'confirm':
    case 'dismiss':
      return list.filter((o) => o.clientId !== action.clientId)
    case 'prune':
      return list.some((o) => action.stored.has(o.clientId)) ? list.filter((o) => !action.stored.has(o.clientId)) : list
    case 'fail':
      return list.map((o) => (o.clientId === action.clientId ? { ...o, failure: action.failure } : o))
    case 'retry':
      return list.map((o) => (o.clientId === action.clientId ? { ...o, after: action.after, failure: null } : o))
  }
}

/** Codes that a later try of the same send can get past; every other answer (a 4xx) will come again. */
const PASSING = new Set(['internal', 'network', 'rate_limited', 'session_expired', 'unauthorized', 'upstream_error'])

/** How a failed send is marked, from the error code: `retry` when trying again can work, else `final`. */
export const sendFailure = (code: string | undefined): 'final' | 'retry' =>
  code === undefined || PASSING.has(code) ? 'retry' : 'final'

/** No such chat (or a block), or no handshake yet: answers that a refetch will not change. */
export const isClosedCode = (code: string | undefined) => code === 'not_found' || code === 'not_in_network'

/** The thread poll: every `ms` while the screen is on top, and never once the chat is closed. */
export const threadPoll = (focused: boolean, code: string | undefined, ms: number) =>
  focused && !isClosedCode(code) ? ms : false

/** Whether to move the read mark to `upTo`: only forward, only on screen, only while the app is in front. */
export const shouldMark = (upTo: number | null, marked: number, visible: boolean): upTo is number =>
  visible && upTo !== null && upTo > marked

/** The newest server id of a thread, 0 when it has none. */
export const newestId = (messages: readonly DmMessage[]) => messages.reduce((n, m) => Math.max(n, m.id), 0)

/** The history pages as the cache holds them, with the confirmed `message` at the front, unless it is already there. */
export function withSent<T extends { pages: { messages: DmMessage[] }[] }>(data: T | undefined, message: DmMessage) {
  if (!data || data.pages.length === 0 || data.pages.some((p) => p.messages.some((m) => m.id === message.id)))
    return data
  const [first, ...rest] = data.pages
  return { ...data, pages: [{ ...first, messages: [message, ...first.messages] }, ...rest] }
}

/** The text that would go out, and whether it may: something left after the trim, at most `max` characters. */
export function draftOf(raw: string, max: number) {
  const text = raw.trim()
  const length = [...text].length
  return { length, ok: length > 0 && length <= max, text }
}

export type ChatRow = {
  at: string
  clientId: string
  /** "Today", "Yesterday" or "12 Dec" above the first message of a day; null inside a day. */
  day: string | null
  /** The last of its group: the time goes under it and its corner on the sender's side is the tail. */
  groupEnd: boolean
  /** The first of its group: it gets the wide gap above it. */
  groupStart: boolean
  id: number | null
  /** Stable from pending to sent, so a confirmed message keeps its cell: the sender and the client ID. */
  key: string
  mine: boolean
  /** Your newest message the other person has read: "Seen" goes under it. */
  seen: boolean
  /** `failed` can be sent again; `rejected` never goes and can only be deleted. */
  status: 'failed' | 'pending' | 'rejected' | 'sent'
  text: string
}

const sameDay = (a: string, b: string) => new Date(a).toDateString() === new Date(b).toDateString()

/** "Today", "Yesterday", else the short date ("12 Dec", with the year when it is not this year). */
export function dayLabel(iso: string, now = new Date()) {
  const day = feedDay(iso, now)
  return day === 'TODAY' ? 'Today' : day === 'YESTERDAY' ? 'Yesterday' : shortDate(iso, now)
}

/** "3:04 PM" in the phone's time zone. */
export function clockTime(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const h = d.getHours()
  return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

type Item = Omit<ChatRow, 'day' | 'groupEnd' | 'groupStart' | 'seen'>

/** The read mark to show: the highest seen so far, since a slower answer can carry an older, lower one. */
export const keepMark = (kept: number, incoming: readonly number[]) => Math.max(kept, ...incoming)

const unsent = (item: Item) => item.status === 'failed' || item.status === 'rejected'

/** One sender, the same day, at most two minutes apart, and neither unsent (an unsent one carries its own line). */
const joins = (a: Item | undefined, b: Item | undefined) =>
  !!a &&
  !!b &&
  a.mine === b.mine &&
  !unsent(a) &&
  !unsent(b) &&
  sameDay(a.at, b.at) &&
  Math.abs(Date.parse(b.at) - Date.parse(a.at)) <= GROUP_MS

/**
 * The rows of a thread, newest first for an inverted list, with the groups and day labels. The server's messages go by
 * id, one of each. Each outgoing one the server does not hold yet goes right after the message that was newest when you
 * sent it (`after`), so a reply that lands first shows under it, and the server's id later puts it in the same place.
 */
export function chatRows(
  messages: readonly DmMessage[],
  pending: readonly Outgoing[],
  me: string,
  now = new Date(),
  seenUpTo = 0,
): ChatRow[] {
  const sent = [...new Map(messages.map((m) => [m.id, m])).values()]
  const stored = new Set(sent.filter((m) => m.from === me).map((m) => m.clientId))
  const seenId = sent.reduce((n, m) => (m.from === me && m.id <= seenUpTo ? Math.max(n, m.id) : n), 0)
  const items: Item[] = [
    ...sent.map((m) => ({
      item: {
        at: m.at,
        clientId: m.clientId,
        id: m.id,
        key: `${m.from}:${m.clientId}`,
        mine: m.from === me,
        status: 'sent' as const,
        text: m.text,
      },
      rank: m.id,
      tier: 0,
    })),
    ...pending
      .filter((o) => !stored.has(o.clientId))
      .map((o) => ({
        item: {
          at: o.at,
          clientId: o.clientId,
          id: null,
          key: `${me}:${o.clientId}`,
          mine: true,
          status:
            o.failure === 'final' ? ('rejected' as const) : o.failure ? ('failed' as const) : ('pending' as const),
          text: o.text,
        },
        rank: o.after,
        tier: 1,
      })),
  ]
    // Stable: outgoing messages with the same `after` keep the order you sent them in.
    .sort((a, b) => a.rank - b.rank || a.tier - b.tier)
    .map(({ item }) => item)
  return items
    .map((item, i) => {
      const prev = items[i - 1]
      return {
        ...item,
        day: !prev || !sameDay(prev.at, item.at) ? dayLabel(item.at, now) : null,
        groupEnd: !joins(item, items[i + 1]),
        groupStart: !joins(prev, item),
        seen: seenId > 0 && item.id === seenId,
      }
    })
    .reverse()
}

/** The one line of an inbox row: whitespace folded, cut to `max` characters with an ellipsis, "You: " when yours. */
export function inboxPreview(last: Pick<DmMessage, 'from' | 'text'>, me: string, max = 80) {
  const chars = [...last.text.replace(/\s+/g, ' ').trim()]
  const text =
    chars.length > max
      ? `${chars
          .slice(0, max - 1)
          .join('')
          .trimEnd()}…`
      : chars.join('')
  return last.from === me ? `You: ${text}` : text
}
