import {
  DM_LIMITS,
  type DmHistoryResponse,
  type DmInboxResponse,
  type DmMessage,
  type DmSendResponse,
  type DmThread,
  type FeedActor,
} from '@tailseek/sdk'
import { Hono, type Context } from 'hono'

import type { Deps } from '../app'
import { requireSession, type AuthEnv } from '../auth/sessions'
import type { Sql, Tx } from '../db'
import { fail, gone, iso, readJson } from '../http'
import { networkOf } from '../network/routes'
import { isBlocked } from '../social/lookup'
import { safeText } from '../text'

const DEMO_ANSWER_MS = 2_000
/** Flood limits per sender, over the last minute: to one person, and to everyone. Normal chat never meets them. */
const PER_PEER_PER_MINUTE = 10
const PER_SENDER_PER_MINUTE = 30
/** What a demo person answers, in turn. Canned on purpose: the crew only shows the flow to a judge who is alone. */
const DEMO_ANSWERS = [
  'gm! Good to meet you.',
  'Nice bag. What are you watching this week?',
  'Same room next time?',
  'Ha, true. Talk soon.',
]
const CLIENT_ID = new RegExp(`^[A-Za-z0-9_-]{1,${DM_LIMITS.maxClientIdLength}}$`)
const WHOLE = /^\d+$/

/** The columns of a `MessageRow`, as the start of a query on the handle `q`. */
const messages = (q: Sql) =>
  q`select m.id, p.address, m.body, m.created_at, m.client_id from dm_messages m join profiles p on p.id = m.sender_id`

type PeerRow = { id: string; address: string; skr_name: string | null; sgt_mint: string | null; demo: boolean }
type MessageRow = { id: number; address: string; body: string; created_at: Date; client_id: string }
type Refusal = 'gone' | 'not_found' | 'not_in_network'

const actorOf = (row: PeerRow): FeedActor => ({
  address: row.address,
  skrName: row.skr_name,
  verified: row.sgt_mint !== null,
  demo: row.demo,
})
const messageOf = (row: MessageRow): DmMessage => ({
  id: row.id,
  from: row.address,
  text: row.body,
  at: iso(row.created_at),
  clientId: row.client_id,
})
/**
 * The two profile IDs of a thread, the lower first in JavaScript order. The text columns are `collate "C"`, the same
 * order for these ASCII IDs, so the `profile_low < profile_high` check of `dm_threads` agrees on any server locale.
 */
const pairOf = (a: string, b: string): [low: string, high: string] => (a < b ? [a, b] : [b, a])

/**
 * The person at `address` when they are in the network of `me` (`networkOf`, the one network rule). `gone` when the
 * caller's account went while the request waited. A missing profile, the caller's own address and a block in either
 * direction give the same `not_found`, so a block looks like a missing profile. A route that writes calls it with the
 * `tx` of that write, so a block or a delete that commits first stops the write.
 */
async function peerOf(q: Sql, me: string, address: string): Promise<PeerRow | Refusal> {
  if ((await q`select 1 from profiles where id = ${me}`).length === 0) return 'gone'
  const [row] = await q<
    PeerRow[]
  >`select id, address, skr_name, sgt_mint, demo from profiles where address = ${address}`
  if (!row || row.id === me) return 'not_found'
  if ((await networkOf(q, me, row.id)).length > 0) return row
  return (await isBlocked(q, me, row.id)) ? 'not_found' : 'not_in_network'
}

const refuse = (c: Context, reason: Refusal) =>
  reason === 'gone'
    ? gone(c)
    : reason === 'not_found'
      ? fail(c, 404, 'not_found', 'There is no profile with this address.')
      : fail(c, 403, 'not_in_network', 'Shake hands with this person first.')

/**
 * Stores one message from `sender` to `peer` and makes the thread on the first message. The same client ID from the
 * same sender with the same text gives the stored message back with `created: false`; with another text it gives null
 * and stores nothing, so a reused key never drops a message in silence. It runs in the `write` of the caller, so two
 * sends with one client ID run one after the other: the second finds the first, and the unique key never fails.
 * `last_message_id` only moves up.
 */
async function store(tx: Tx, sender: string, peer: string, text: string, clientId: string, at: string) {
  const [low, high] = pairOf(sender, peer)
  await tx`insert into dm_threads (profile_low, profile_high) values (${low}, ${high}) on conflict do nothing`
  const [thread] = await tx<{ id: number }[]>`
    select id from dm_threads where profile_low = ${low} and profile_high = ${high}`
  const [old] = await tx<MessageRow[]>`
    ${messages(tx)} where m.thread_id = ${thread!.id} and m.sender_id = ${sender} and m.client_id = ${clientId}`
  if (old) return old.body === text ? { message: messageOf(old), created: false } : null
  const [{ id }] = await tx<{ id: number }[]>`
    insert into dm_messages (thread_id, sender_id, client_id, body, created_at)
    values (${thread!.id}, ${sender}, ${clientId}, ${text}, ${at}) returning id`
  await tx`update dm_threads set last_message_id = greatest(last_message_id, ${id}::int) where id = ${thread!.id}`
  const [row] = await tx<MessageRow[]>`${messages(tx)} where m.id = ${id}`
  return { message: messageOf(row!), created: true }
}

/**
 * Moves the read mark of `reader` in its thread with `other` up to `upTo`, never down and never past the newest
 * message of `other`, so the mark is always one of the messages that `reader` received. The new mark, or null when it
 * did not move or there is no thread.
 */
async function readUp(tx: Tx, reader: string, other: string, upTo: number) {
  const [low, high] = pairOf(reader, other)
  const column = tx(low === reader ? 'low_read_id' : 'high_read_id')
  const [row] = await tx<{ mark: number }[]>`
    with target as (
      select t.id, least(${upTo}::bigint, coalesce(max(m.id), 0)) as mark
      from dm_threads t left join dm_messages m on m.thread_id = t.id and m.sender_id = ${other}
      where t.profile_low = ${low} and t.profile_high = ${high}
      group by t.id)
    update dm_threads t set ${column} = target.mark from target
    where t.id = target.id and t.${column} < target.mark
    returning t.${column} as mark`
  return row?.mark ?? null
}

/**
 * Direct messages between members of one network (`GET /dm`, `GET /dm/:address`, `POST /dm/:address`,
 * `PUT /dm/:address/read`). The network rule decides who can write, so a block or a deleted account ends a thread at
 * once. The `dm` socket messages and the push to the peer's phones go out after the commit, only for a new message;
 * `dm_read` goes out after the commit, only when a read mark moved up. The log line has the route pattern only, never a
 * text.
 */
export function dmRoutes({ db, write, env, now, hub, later, push }: Deps) {
  const app = new Hono<AuthEnv>()
  const session = requireSession(db, now)

  /**
   * After 2 s, the next canned answer of a demo person, unless the network rule broke while it waited. First the demo
   * person reads up to the newest message, so the caller sees "seen". The answer number is the count of the demo
   * person's messages in the thread, so its client ID makes a run again a retry.
   */
  function answerAsDemo(demo: PeerRow, to: { id: string; address: string }) {
    later(async () => {
      const out = await write(async (tx) => {
        if (typeof (await peerOf(tx, demo.id, to.address)) === 'string') return null
        const read = await readUp(tx, demo.id, to.id, Number.MAX_SAFE_INTEGER)
        const [low, high] = pairOf(demo.id, to.id)
        const [{ n }] = await tx<{ n: number }[]>`
          select count(*)::int as n from dm_messages m join dm_threads t on t.id = m.thread_id
          where t.profile_low = ${low} and t.profile_high = ${high} and m.sender_id = ${demo.id}`
        const text = DEMO_ANSWERS[n % DEMO_ANSWERS.length]!
        return { read, stored: await store(tx, demo.id, to.id, text, `demo-${n + 1}`, iso(now())) }
      })
      if (!out) return
      if (out.read !== null) hub.send(to.id, { t: 'dm_read', peer: demo.address, upTo: out.read })
      const stored = out.stored
      if (!stored?.created) return
      hub.send(to.id, { t: 'dm', peer: demo.address, message: stored.message })
      push.dm(to.id, { address: demo.address, skrName: demo.skr_name })
    }, DEMO_ANSWER_MS)
  }

  /**
   * One query for every thread of the caller, with the peer, the newest message and the unread count, then the network
   * rule. Ceiling: it reads all the caller's threads and network, which grow only with complete handshakes.
   */
  app.get('/dm', session, async (c) => {
    const me = c.var.profile.id
    const network = new Set((await networkOf(db, me)).map((person) => person.address))
    const rows = await db<
      (MessageRow &
        Omit<PeerRow, 'id' | 'address'> & {
          peer_id: string
          peer_address: string
          unread: number
          peer_read: number
        })[]
    >`
      select m.id, s.address, m.body, m.created_at, m.client_id,
        p.id as peer_id, p.address as peer_address, p.skr_name, p.sgt_mint, p.demo,
        (select count(*)::int from dm_messages u where u.thread_id = t.id and u.sender_id <> ${me}
           and u.id > case when t.profile_low = ${me} then t.low_read_id else t.high_read_id end) as unread,
        case when t.profile_low = ${me} then t.high_read_id else t.low_read_id end as peer_read
      from dm_threads t
      join profiles p on p.id = case when t.profile_low = ${me} then t.profile_high else t.profile_low end
      join dm_messages m on m.id = t.last_message_id
      join profiles s on s.id = m.sender_id
      where t.profile_low = ${me} or t.profile_high = ${me}
      order by t.last_message_id desc`
    const threads = rows
      .filter((row) => network.has(row.peer_address))
      .slice(0, DM_LIMITS.maxThreads)
      .map((row): DmThread => ({
        peer: actorOf({ ...row, id: row.peer_id, address: row.peer_address }),
        last: messageOf(row),
        unread: row.unread,
        peerReadUpTo: row.peer_read,
      }))
    return c.json({ threads } satisfies DmInboxResponse)
  })

  /** A `before` above the largest safe integer reads as that integer: no message ID comes near it. */
  app.get('/dm/:address', session, async (c) => {
    const before = c.req.query('before')
    if (before !== undefined && !WHOLE.test(before))
      return fail(c, 400, 'bad_request', 'before must be a whole number.')
    const me = c.var.profile.id
    const peer = await peerOf(db, me, c.req.param('address'))
    if (typeof peer === 'string') return refuse(c, peer)
    const [low, high] = pairOf(me, peer.id)
    const below = Math.min(before === undefined ? Infinity : Number(before), Number.MAX_SAFE_INTEGER)
    const rows = await db<MessageRow[]>`
      ${messages(db)} join dm_threads t on t.id = m.thread_id
      where t.profile_low = ${low} and t.profile_high = ${high} and m.id < ${below}::bigint
      order by m.id desc limit ${DM_LIMITS.page + 1}`
    const [thread] = await db<{ peer_read: number }[]>`
      select case when profile_low = ${me} then high_read_id else low_read_id end as peer_read
      from dm_threads where profile_low = ${low} and profile_high = ${high}`
    const page = rows.slice(0, DM_LIMITS.page).map(messageOf)
    const nextBefore = rows.length > DM_LIMITS.page ? page.at(-1)!.id : null
    const peerReadUpTo = thread?.peer_read ?? 0
    return c.json({ peer: actorOf(peer), messages: page, nextBefore, peerReadUpTo } satisfies DmHistoryResponse)
  })

  app.post('/dm/:address', session, async (c) => {
    const body = await readJson(c)
    const text = safeText(body?.text, DM_LIMITS.maxChars)
    const clientId = body?.clientId
    if (text === null || typeof clientId !== 'string' || !CLIENT_ID.test(clientId))
      return fail(c, 400, 'bad_request', `Send text of 1 to ${DM_LIMITS.maxChars} characters and a clientId.`)
    const me = c.var.profile
    const out = await write(async (tx) => {
      const peer = await peerOf(tx, me.id, c.req.param('address'))
      if (typeof peer === 'string') return refuse(c, peer)
      const [low, high] = pairOf(me.id, peer.id)
      const [sent] = await tx<{ total: number; peer: number }[]>`
        select count(*)::int as total,
          (count(*) filter (where thread_id = (
            select id from dm_threads where profile_low = ${low} and profile_high = ${high})))::int as peer
        from dm_messages where sender_id = ${me.id} and created_at >= ${iso(now() - 60_000)}`
      if (sent!.peer >= PER_PEER_PER_MINUTE || sent!.total >= PER_SENDER_PER_MINUTE)
        return fail(c, 429, 'rate_limited', 'Too many messages. Wait a minute.')
      const stored = await store(tx, me.id, peer.id, text, clientId, iso(now()))
      if (!stored) return fail(c, 400, 'bad_request', 'This clientId was used for another message.')
      return { peer, ...stored }
    })
    if (out instanceof Response) return out
    const { peer, message, created } = out
    if (created) {
      hub.send(peer.id, { t: 'dm', peer: me.address, message })
      hub.send(me.id, { t: 'dm', peer: peer.address, message })
      push.dm(peer.id, { address: me.address, skrName: me.skr_name })
      if (peer.demo && env.demoCrew) answerAsDemo(peer, me)
    }
    return c.json({ message } satisfies DmSendResponse, created ? 201 : 200)
  })

  app.put('/dm/:address/read', session, async (c) => {
    const upTo = (await readJson(c))?.upTo
    if (typeof upTo !== 'number' || !Number.isSafeInteger(upTo) || upTo < 0)
      return fail(c, 400, 'bad_request', 'upTo must be a whole number.')
    const me = c.var.profile
    const out = await write(async (tx) => {
      const peer = await peerOf(tx, me.id, c.req.param('address'))
      if (typeof peer === 'string') return refuse(c, peer)
      return { peer, mark: await readUp(tx, me.id, peer.id, upTo) }
    })
    if (out instanceof Response) return out
    if (out.mark !== null) hub.send(out.peer.id, { t: 'dm_read', peer: me.address, upTo: out.mark })
    return c.body(null, 204)
  })

  return app
}
