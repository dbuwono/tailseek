import type { Database } from 'bun:sqlite'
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
import { fail, gone, guarded, iso, readJson } from '../http'
import { networkOf } from '../network/routes'
import { isBlocked } from '../social/lookup'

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
/**
 * C0 and C1 control characters except the tab, the line feed and the carriage return; the bidi embeddings, overrides
 * and isolates, which can make text show in another order; and a lone surrogate, which SQLite stores as other text.
 */
const FORBIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\p{Cs}]/u
/** One character that shows: not a space, not a format character, not a blank filler such as U+2800 or U+3164. */
const VISIBLE = /[^\p{White_Space}\p{Cf}\u115f\u1160\u2800\u3164\uffa0]/u
/** More than 10 combining marks in a row draw over the lines around them. */
const MARK_RUN = /\p{M}{11}/u
const WHOLE = /^\d+$/
const MESSAGE =
  'select m.id, p.address, m.body, m.created_at, m.client_id from dm_messages m join profiles p on p.id = m.sender_id'

type PeerRow = { id: string; address: string; skr_name: string | null; sgt_mint: string | null; demo: number }
type MessageRow = { id: number; address: string; body: string; created_at: string; client_id: string }
type Refusal = 'gone' | 'not_found' | 'not_in_network'

const actorOf = (row: PeerRow): FeedActor => ({
  address: row.address,
  skrName: row.skr_name,
  verified: row.sgt_mint !== null,
  demo: row.demo === 1,
})
const messageOf = (row: MessageRow): DmMessage => ({
  id: row.id,
  from: row.address,
  text: row.body,
  at: row.created_at,
  clientId: row.client_id,
})
const pairOf = (a: string, b: string): [low: string, high: string] => (a < b ? [a, b] : [b, a])

/**
 * The person at `address` when they are in the network of `me` (`networkOf`, the one network rule). `gone` when the
 * caller's account went while the request waited. A missing profile, the caller's own address and a block in either
 * direction give the same `not_found`, so a block looks like a missing profile.
 */
function peerOf(db: Database, me: string, address: string): PeerRow | Refusal {
  if (!db.query('select 1 from profiles where id = ?').get(me)) return 'gone'
  const row = db
    .query('select id, address, skr_name, sgt_mint, demo from profiles where address = ?')
    .get(address) as PeerRow | null
  if (!row || row.id === me) return 'not_found'
  if (networkOf(db, me, row.id).length > 0) return row
  return isBlocked(db, me, row.id) ? 'not_found' : 'not_in_network'
}

const refuse = (c: Context, reason: Refusal) =>
  reason === 'gone'
    ? gone(c)
    : reason === 'not_found'
      ? fail(c, 404, 'not_found', 'There is no profile with this address.')
      : fail(c, 403, 'not_in_network', 'Shake hands with this person first.')

/** The message text with its ends trimmed, or null when it breaks a `DM_LIMITS` rule or a character rule above. */
function textOf(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  return [...text].length <= DM_LIMITS.maxChars && VISIBLE.test(text) && !FORBIDDEN.test(text) && !MARK_RUN.test(text)
    ? text
    : null
}

/**
 * Stores one message from `sender` to `peer` and makes the thread on the first message. The same client ID from the
 * same sender with the same text gives the stored message back with `created: false`; with another text it gives null
 * and stores nothing, so a reused key never drops a message in silence. Run it in a transaction.
 */
function store(db: Database, sender: string, peer: string, text: string, clientId: string, at: string) {
  const [low, high] = pairOf(sender, peer)
  db.run('insert into dm_threads (profile_low, profile_high) values (?, ?) on conflict do nothing', [low, high])
  const thread = (
    db.query('select id from dm_threads where profile_low = ? and profile_high = ?').get(low, high) as { id: number }
  ).id
  const old = db
    .query(`${MESSAGE} where m.thread_id = ? and m.sender_id = ? and m.client_id = ?`)
    .get(thread, sender, clientId) as MessageRow | null
  if (old) return old.body === text ? { message: messageOf(old), created: false } : null
  const { id } = db
    .query(
      'insert into dm_messages (thread_id, sender_id, client_id, body, created_at) values (?, ?, ?, ?, ?) returning id',
    )
    .get(thread, sender, clientId, text, at) as { id: number }
  db.run('update dm_threads set last_message_id = ? where id = ?', [id, thread])
  return { message: messageOf(db.query(`${MESSAGE} where m.id = ?`).get(id) as MessageRow), created: true }
}

/**
 * Direct messages between members of one network (`GET /dm`, `GET /dm/:address`, `POST /dm/:address`,
 * `PUT /dm/:address/read`). The network rule decides who can write, so a block or a deleted account ends a thread at
 * once. The `dm` socket messages go out after the commit. The log line has the route pattern only, never a text.
 */
export function dmRoutes({ db, env, now, hub, later }: Deps) {
  const app = new Hono<AuthEnv>()
  const session = requireSession(db, now)

  /** The next canned answer of a demo person, unless the network rule broke while it waited. */
  function answerAsDemo(demo: PeerRow, to: { id: string; address: string }) {
    if (typeof peerOf(db, demo.id, to.address) === 'string') return
    const stored = db.transaction(() => {
      const [low, high] = pairOf(demo.id, to.id)
      const { n } = db
        .query(
          `select count(*) as n from dm_messages m join dm_threads t on t.id = m.thread_id
           where t.profile_low = ? and t.profile_high = ? and m.sender_id = ?`,
        )
        .get(low, high, demo.id) as { n: number }
      const text = DEMO_ANSWERS[n % DEMO_ANSWERS.length]!
      return store(db, demo.id, to.id, text, `demo-${n + 1}`, iso(now()))
    })()
    if (stored?.created) hub.send(to.id, { t: 'dm', peer: demo.address, message: stored.message })
  }

  /**
   * One query for every thread of the caller, with the peer, the newest message and the unread count, then the network
   * rule. Ceiling: it reads all the caller's threads and network, which grow only with complete handshakes.
   */
  app.get('/dm', session, (c) => {
    const me = c.var.profile.id
    const network = new Set(networkOf(db, me).map((person) => person.address))
    const rows = db
      .query(
        `select m.id, s.address, m.body, m.created_at, m.client_id,
           p.id as peer_id, p.address as peer_address, p.skr_name, p.sgt_mint, p.demo,
           (select count(*) from dm_messages u where u.thread_id = t.id and u.sender_id != ?1
              and u.id > case when t.profile_low = ?1 then t.low_read_id else t.high_read_id end) as unread
         from dm_threads t
         join profiles p on p.id = case when t.profile_low = ?1 then t.profile_high else t.profile_low end
         join dm_messages m on m.id = t.last_message_id
         join profiles s on s.id = m.sender_id
         where t.profile_low = ?1 or t.profile_high = ?1
         order by t.last_message_id desc`,
      )
      .all(me) as (MessageRow &
      Omit<PeerRow, 'id' | 'address'> & { peer_id: string; peer_address: string; unread: number })[]
    const threads = rows
      .filter((row) => network.has(row.peer_address))
      .slice(0, DM_LIMITS.maxThreads)
      .map((row): DmThread => ({
        peer: actorOf({ ...row, id: row.peer_id, address: row.peer_address }),
        last: messageOf(row),
        unread: row.unread,
      }))
    return c.json({ threads } satisfies DmInboxResponse)
  })

  app.get('/dm/:address', session, (c) => {
    const before = c.req.query('before')
    if (before !== undefined && !WHOLE.test(before))
      return fail(c, 400, 'bad_request', 'before must be a whole number.')
    const me = c.var.profile.id
    const peer = peerOf(db, me, c.req.param('address'))
    if (typeof peer === 'string') return refuse(c, peer)
    const [low, high] = pairOf(me, peer.id)
    const rows = db
      .query(
        `${MESSAGE} join dm_threads t on t.id = m.thread_id
         where t.profile_low = ? and t.profile_high = ? and m.id < ? order by m.id desc limit ?`,
      )
      .all(
        low,
        high,
        before === undefined ? Number.MAX_SAFE_INTEGER : Number(before),
        DM_LIMITS.page + 1,
      ) as MessageRow[]
    const messages = rows.slice(0, DM_LIMITS.page).map(messageOf)
    const nextBefore = rows.length > DM_LIMITS.page ? messages.at(-1)!.id : null
    return c.json({ peer: actorOf(peer), messages, nextBefore } satisfies DmHistoryResponse)
  })

  app.post('/dm/:address', session, async (c) => {
    const body = await readJson(c)
    const text = textOf(body?.text)
    const clientId = body?.clientId
    if (text === null || typeof clientId !== 'string' || !CLIENT_ID.test(clientId))
      return fail(c, 400, 'bad_request', `Send text of 1 to ${DM_LIMITS.maxChars} characters and a clientId.`)
    const me = c.var.profile
    const peer = peerOf(db, me.id, c.req.param('address'))
    if (typeof peer === 'string') return refuse(c, peer)
    const since = iso(now() - 60_000)
    const sent = db
      .query(
        `select count(*) as total,
                count(*) filter (where thread_id = (select id from dm_threads where profile_low = ?2 and profile_high = ?3)) as peer
         from dm_messages where sender_id = ?1 and created_at >= ?4`,
      )
      .get(me.id, ...pairOf(me.id, peer.id), since) as { total: number; peer: number }
    if (sent.peer >= PER_PEER_PER_MINUTE || sent.total >= PER_SENDER_PER_MINUTE)
      return fail(c, 429, 'rate_limited', 'Too many messages. Wait a minute.')
    const stored = db.transaction(() => store(db, me.id, peer.id, text, clientId, iso(now())))()
    if (!stored) return fail(c, 400, 'bad_request', 'This clientId was used for another message.')
    const { message, created } = stored
    if (created) {
      hub.send(peer.id, { t: 'dm', peer: me.address, message })
      hub.send(me.id, { t: 'dm', peer: peer.address, message })
      if (peer.demo === 1 && env.demoCrew)
        later(
          guarded('demo answer', () => answerAsDemo(peer, me)),
          DEMO_ANSWER_MS,
        )
    }
    return c.json({ message } satisfies DmSendResponse, created ? 201 : 200)
  })

  app.put('/dm/:address/read', session, async (c) => {
    const upTo = (await readJson(c))?.upTo
    if (typeof upTo !== 'number' || !Number.isSafeInteger(upTo) || upTo < 0)
      return fail(c, 400, 'bad_request', 'upTo must be a whole number.')
    const me = c.var.profile.id
    const peer = peerOf(db, me, c.req.param('address'))
    if (typeof peer === 'string') return refuse(c, peer)
    const [low, high] = pairOf(me, peer.id)
    const column = low === me ? 'low_read_id' : 'high_read_id'
    db.run(
      `update dm_threads set ${column} = max(${column}, min(?, last_message_id)) where profile_low = ? and profile_high = ?`,
      [upTo, low, high],
    )
    return c.body(null, 204)
  })

  return app
}
