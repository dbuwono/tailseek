import type { DmMessage } from '@tailseek/sdk'

import { feedDay } from '../../feed/util/feed-sections.ts'
import { shortDate } from '../../network/util/met-line.ts'

/** Messages of one sender this close together share a group: tighter spacing, one time under the last. */
const GROUP_MS = 2 * 60_000

/** A message you sent that the server has not stored yet: on its way, or `failed` and waiting for a retry. */
export type Outgoing = { at: string; clientId: string; failed: boolean; text: string }

export type OutboxAction =
  { message: Omit<Outgoing, 'failed'>; type: 'send' } | { clientId: string; type: 'confirm' | 'fail' | 'retry' }

/** The outbox of one thread after `action`: a send joins the end, a confirm leaves, a fail and a retry flip the mark. */
export function outbox(list: readonly Outgoing[], action: OutboxAction): Outgoing[] {
  if (action.type === 'send') return [...list, { ...action.message, failed: false }]
  if (action.type === 'confirm') return list.filter((o) => o.clientId !== action.clientId)
  return list.map((o) => (o.clientId === action.clientId ? { ...o, failed: action.type === 'fail' } : o))
}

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
  status: 'failed' | 'pending' | 'sent'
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

type Item = Omit<ChatRow, 'day' | 'groupEnd' | 'groupStart'>

/** One sender, the same day, at most two minutes apart, and neither failed (a failed one carries its own line). */
const joins = (a: Item | undefined, b: Item | undefined) =>
  !!a &&
  !!b &&
  a.mine === b.mine &&
  a.status !== 'failed' &&
  b.status !== 'failed' &&
  sameDay(a.at, b.at) &&
  Math.abs(Date.parse(b.at) - Date.parse(a.at)) <= GROUP_MS

/**
 * The rows of a thread, newest first for an inverted list: the server's messages by id (one of each), then your
 * outgoing ones that the server does not have yet in the order you sent them, with the groups and day labels.
 */
export function chatRows(
  messages: readonly DmMessage[],
  pending: readonly Outgoing[],
  me: string,
  now = new Date(),
): ChatRow[] {
  const sent = [...new Map(messages.map((m) => [m.id, m])).values()].sort((a, b) => a.id - b.id)
  const stored = new Set(sent.filter((m) => m.from === me).map((m) => m.clientId))
  const items: Item[] = [
    ...sent.map((m) => ({
      at: m.at,
      clientId: m.clientId,
      id: m.id,
      key: `${m.from}:${m.clientId}`,
      mine: m.from === me,
      status: 'sent' as const,
      text: m.text,
    })),
    ...pending
      .filter((o) => !stored.has(o.clientId))
      .map((o) => ({
        at: o.at,
        clientId: o.clientId,
        id: null,
        key: `${me}:${o.clientId}`,
        mine: true,
        status: o.failed ? ('failed' as const) : ('pending' as const),
        text: o.text,
      })),
  ]
  return items
    .map((item, i) => {
      const prev = items[i - 1]
      return {
        ...item,
        day: !prev || !sameDay(prev.at, item.at) ? dayLabel(item.at, now) : null,
        groupEnd: !joins(item, items[i + 1]),
        groupStart: !joins(prev, item),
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
