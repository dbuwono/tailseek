import type { Badge, BadgeId, FeedActor, FeedItem, FeedResponse } from '@tailseek/sdk'
import { Hono } from 'hono'

import type { Deps } from '../app'
import type { ProfileRow } from '../auth/profiles'
import { requireSession, type AuthEnv } from '../auth/sessions'
import { fail, iso } from '../http'
import { networkOf } from '../network/routes'
import { cardOf, shownBadges } from './card'

const PAGE_SIZE = 30
const MAX_HOLD_DAYS = 14
const DAY_MS = 86_400_000

type EventRow = { address: string; room_id: string; room_name: string; closed_at: Date; met: number }

/** Newest first, then `id` descending: the order of the pages and the key of the cursor. */
const newer = (a: { at: string; id: string }, b: { at: string; id: string }) =>
  b.at.localeCompare(a.at) || b.id.localeCompare(a.id)

const encode = ({ at, id }: { at: string; id: string }) => Buffer.from(JSON.stringify([at, id])).toString('base64url')

function decode(cursor: string): { at: string; id: string } | null {
  try {
    const [at, id] = JSON.parse(Buffer.from(cursor, 'base64url').toString())
    return typeof at === 'string' && typeof id === 'string' ? { at, id } : null
  } catch {
    return null
  }
}

/**
 * `GET /feed` (spec 4.3). The actors are the caller's network (rule 3.2, which also drops a block, rule 3.5). A holding
 * and an event come only from the card of the actor now (rule 3.1), so a Ghost gives badge items only: a badge is not
 * card data. Ceiling: it builds every item of the network on each request, then cuts the page; the network is at most
 * 500 people. Upgrade path: a stored feed table.
 */
export function feedRoutes({ db, now, metrics }: Deps) {
  const app = new Hono<AuthEnv>()

  app.get('/feed', requireSession(db, now), async (c) => {
    const cursor = c.req.query('cursor')
    const after = cursor === undefined ? null : decode(cursor)
    if (cursor !== undefined && !after) return fail(c, 400, 'bad_request', 'The cursor is not valid.')

    const people = await networkOf(db, c.var.profile.id)
    if (people.length === 0) return c.json({ items: [], nextCursor: null } satisfies FeedResponse)
    const addresses = db.array(
      people.map((person) => person.address),
      'text',
    )

    const rows = await db<ProfileRow[]>`select * from profiles where address = any(${addresses})`
    const fetched = new Map(
      (
        await db<{ address: string; fetched_at: Date }[]>`
          select address, fetched_at from wallet_metrics_cache where address = any(${addresses})`
      ).map((row) => [row.address, row.fetched_at.getTime()]),
    )
    const badges = new Map<string, Badge[]>()
    for (const row of await db<{ address: string; badge_id: BadgeId; earned_at: Date }[]>`
      select p.address, b.badge_id, b.earned_at from badges b join profiles p on p.id = b.profile_id
      where p.address = any(${addresses})`)
      badges.set(row.address, [...(badges.get(row.address) ?? []), { id: row.badge_id, earnedAt: iso(row.earned_at) }])
    const events = new Map<string, EventRow[]>()
    for (const row of await db<EventRow[]>`
      select p.address, r.id as room_id, r.name as room_name, r.closed_at,
             (select count(*)::int from handshakes h
              where h.room_id = r.id and h.status = 'complete' and p.id in (h.profile_a, h.profile_b)) as met
      from room_visits v join profiles p on p.id = v.profile_id join rooms r on r.id = v.room_id
      where p.address = any(${addresses}) and v.last_preset != 'ghost' and r.is_public and r.closed_at is not null`)
      events.set(row.address, [...(events.get(row.address) ?? []), row])
    const reads = await Promise.all(rows.map((row) => metrics.read(row.address)))

    const items: FeedItem[] = []
    for (const [i, row] of rows.entries()) {
      const actor: FeedActor = {
        address: row.address,
        skrName: people.find((person) => person.address === row.address)!.skrName,
        verified: row.sgt_mint !== null,
        demo: row.demo,
      }
      const earned = badges.get(row.address) ?? []
      const card = cardOf(row, reads[i]!, earned)
      for (const badge of shownBadges(card, earned))
        items.push({
          kind: 'badge',
          id: `badge:${row.address}:${badge.id}`,
          at: badge.earnedAt,
          actor,
          badge: badge.id,
        })
      if (!card) continue
      const stamp = fetched.get(row.address) ?? Number.NaN
      for (const { token, symbol, holdDays } of card.holdings)
        if (token && typeof holdDays === 'number' && holdDays <= MAX_HOLD_DAYS && !Number.isNaN(stamp))
          items.push({
            kind: 'holding',
            id: `holding:${row.address}:${token}`,
            at: iso(stamp - holdDays * DAY_MS),
            actor,
            token,
            symbol: symbol ?? '',
            holdDays,
            quote: null,
          })
      for (const event of events.get(row.address) ?? [])
        items.push({
          kind: 'event',
          id: `event:${row.address}:${event.room_id}`,
          at: iso(event.closed_at),
          actor,
          roomId: event.room_id,
          roomName: event.room_name,
          met: event.met,
        })
    }

    items.sort(newer)
    const rest = after ? items.filter((item) => newer(after, item) < 0) : items
    const page = rest.slice(0, PAGE_SIZE)
    const held = page.filter((item) => item.kind === 'holding')
    const quotes = new Map(
      (held.length ? await metrics.quotes(held.map(({ token, symbol }) => ({ token, symbol }))) : []).map((quote) => [
        quote.token,
        quote,
      ]),
    )
    return c.json({
      items: page.map((item) => (item.kind === 'holding' ? { ...item, quote: quotes.get(item.token) ?? null } : item)),
      nextCursor: rest.length > PAGE_SIZE ? encode(page[PAGE_SIZE - 1]!) : null,
    } satisfies FeedResponse)
  })

  return app
}
