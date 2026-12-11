import type { DmMessage } from '@tailseek/sdk'

import { feedDay } from '../../feed/util/feed-sections.ts'
import { shortDate } from '../../network/util/met-line.ts'

const GROUP_MS = 2 * 60_000

/** Anchor pending messages so incoming replies cannot move them ahead of the messages they answer. */
export type Outgoing = { after: number; at: string; clientId: string; failure: 'final' | 'retry' | null; text: string }

export type OutboxAction =
  | { message: Omit<Outgoing, 'failure'>; type: 'send' }
  | { clientId: string; type: 'confirm' | 'dismiss' }
  | { clientId: string; failure: 'final' | 'retry'; type: 'fail' }
  | { after: number; clientId: string; type: 'retry' }
  | { stored: ReadonlySet<string>; type: 'prune' }

/** Prune messages already on the server so a lost response cannot cause a duplicate. */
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

const PASSING = new Set(['internal', 'network', 'rate_limited', 'session_expired', 'unauthorized', 'upstream_error'])

export const sendFailure = (code: string | undefined): 'final' | 'retry' =>
  code === undefined || PASSING.has(code) ? 'retry' : 'final'

/** No such chat (or a block), or no handshake yet: answers that a refetch will not change. */
export const isClosedCode = (code: string | undefined) => code === 'not_found' || code === 'not_in_network'

export const threadPoll = (focused: boolean, code: string | undefined, ms: number) =>
  focused && !isClosedCode(code) ? ms : false

export const shouldMark = (upTo: number | null, marked: number, visible: boolean): upTo is number =>
  visible && upTo !== null && upTo > marked

export const newestId = (messages: readonly DmMessage[]) => messages.reduce((n, m) => Math.max(n, m.id), 0)

export function withSent<T extends { pages: { messages: DmMessage[] }[] }>(data: T | undefined, message: DmMessage) {
  if (!data || data.pages.length === 0 || data.pages.some((p) => p.messages.some((m) => m.id === message.id)))
    return data
  const [first, ...rest] = data.pages
  return { ...data, pages: [{ ...first, messages: [message, ...first.messages] }, ...rest] }
}

export function draftOf(raw: string, max: number) {
  const text = raw.trim()
  const length = [...text].length
  return { length, ok: length > 0 && length <= max, text }
}

export type ChatRow = {
  at: string
  clientId: string
  day: string | null
  groupEnd: boolean
  groupStart: boolean
  id: number | null
  /** Stable from pending to sent, so a confirmed message keeps its cell: the sender and the client ID. */
  key: string
  mine: boolean

  seen: boolean
  status: 'failed' | 'pending' | 'rejected' | 'sent'
  text: string
}

const sameDay = (a: string, b: string) => new Date(a).toDateString() === new Date(b).toDateString()

export function dayLabel(iso: string, now = new Date()) {
  const day = feedDay(iso, now)
  return day === 'TODAY' ? 'Today' : day === 'YESTERDAY' ? 'Yesterday' : shortDate(iso, now)
}

export function clockTime(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const h = d.getHours()
  return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

type Item = Omit<ChatRow, 'day' | 'groupEnd' | 'groupStart' | 'seen'>

/** Keep the highest read mark when responses arrive out of order. */
export const keepMark = (kept: number, incoming: readonly number[]) => Math.max(kept, ...incoming)

const unsent = (item: Item) => item.status === 'failed' || item.status === 'rejected'

const joins = (a: Item | undefined, b: Item | undefined) =>
  !!a &&
  !!b &&
  a.mine === b.mine &&
  !unsent(a) &&
  !unsent(b) &&
  sameDay(a.at, b.at) &&
  Math.abs(Date.parse(b.at) - Date.parse(a.at)) <= GROUP_MS

/** Anchor each pending row to the last server ID it saw so replies cannot reorder it. */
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
