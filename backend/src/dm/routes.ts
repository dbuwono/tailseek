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
import { haveMet, isBlocked } from '../social/lookup'

const DEMO_ANSWER_MS = 2_000
/** What a demo person answers, in turn. Canned on purpose: the crew only shows the flow to a judge who is alone. */
const DEMO_ANSWERS = [
  'gm! Good to meet you.',
  'Nice bag. What are you watching this week?',
  'Same room next time?',
  'Ha, true. Talk soon.',
]
const CLIENT_ID = new RegExp(`^[A-Za-z0-9_-]{1,${DM_LIMITS.maxClientIdLength}}$`)
/** C0 and C1 control characters, except the tab, the line feed and the carriage return. */
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/
const WHOLE = /^\d+$/
const MESSAGE =
  'select m.id, p.address, m.body, m.created_at, m.client_id from dm_messages m join profiles p on p.id = m.sender_id'

type PeerRow = { id: string; address: string; skr_name: string | null; sgt_mint: string | null; demo: number }
type MessageRow = { id: number; address: string; body: string; created_at: string; client_id: string }
type Refusal = 'not_found' | 'not_in_network'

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
 * The person at `address` when the network rule holds for `me` and them. A missing profile, the caller's own address
 * and a block in either direction give the same `not_found`, so a block looks like a missing profile.
 */
function peerOf(db: Database, me: string, address: string): PeerRow | Refusal {
  const row = db
    .query('select id, address, skr_name, sgt_mint, demo from profiles where address = ?')
    .get(address) as PeerRow | null
  if (!row || row.id === me || isBlocked(db, me, row.id)) return 'not_found'
  return haveMet(db, me, row.id) ? row : 'not_in_network'
}

const refuse = (c: Context, reason: Refusal) =>
  reason === 'not_found'
    ? fail(c, 404, 'not_found', 'There is no profile with this address.')
    : fail(c, 403, 'not_in_network', 'Shake hands with this person first.')

/** The message text with its ends trimmed, or null when it breaks a `DM_LIMITS` rule or holds a control character. */
function textOf(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  const chars = [...text].length
  return chars > 0 && chars <= DM_LIMITS.maxChars && !CONTROL.test(text) ? text : null
}

/**
 * Stores one message from `sender` to `peer` and makes the thread on the first message. The same client ID from the
 * same sender gives the stored message back with `created: false`, whatever the new text is. Run it in a transaction.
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
  if (old) return { message: messageOf(old), created: false }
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

  /** The next canned answer of a demo person, unless the network rule broke while it waited or the crew is off. */
  function answerAsDemo(demo: PeerRow, to: { id: string; address: string }) {
    if (!env.demoCrew || typeof peerOf(db, demo.id, to.address) === 'string') return
    const message = db.transaction(() => {
      const [low, high] = pairOf(demo.id, to.id)
      const { n } = db
        .query(
          `select count(*) as n from dm_messages m join dm_threads t on t.id = m.thread_id
           where t.profile_low = ? and t.profile_high = ? and m.sender_id = ?`,
        )
        .get(low, high, demo.id) as { n: number }
      const text = DEMO_ANSWERS[n % DEMO_ANSWERS.length]!
      return store(db, demo.id, to.id, text, `demo-${n + 1}`, iso(now())).message
    })()
    hub.send(to.id, { t: 'dm', peer: demo.address, message })
  }

  app.get('/dm', session, (c) => {
    const me = c.var.profile.id
    const rows = db
      .query(
        `select id, last_message_id,
           case when profile_low = ?1 then profile_high else profile_low end as peer_id,
           case when profile_low = ?1 then low_read_id else high_read_id end as read_id
         from dm_threads where profile_low = ?1 or profile_high = ?1 order by last_message_id desc`,
      )
      .all(me) as { id: number; last_message_id: number; peer_id: string; read_id: number }[]
    const threads = rows
      .filter((row) => !isBlocked(db, me, row.peer_id))
      .slice(0, DM_LIMITS.maxThreads)
      .map((row): DmThread => {
        const peer = db
          .query('select id, address, skr_name, sgt_mint, demo from profiles where id = ?')
          .get(row.peer_id) as PeerRow
        const last = db.query(`${MESSAGE} where m.id = ?`).get(row.last_message_id) as MessageRow
        const { unread } = db
          .query('select count(*) as unread from dm_messages where thread_id = ? and id > ? and sender_id != ?')
          .get(row.id, row.read_id, me) as { unread: number }
        return { peer: actorOf(peer), last: messageOf(last), unread }
      })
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
    const messages = (
      db
        .query(
          `${MESSAGE} join dm_threads t on t.id = m.thread_id
           where t.profile_low = ? and t.profile_high = ? and m.id < ? order by m.id desc limit ?`,
        )
        .all(low, high, before === undefined ? Number.MAX_SAFE_INTEGER : Number(before), DM_LIMITS.page) as MessageRow[]
    ).map(messageOf)
    const nextBefore = messages.length === DM_LIMITS.page ? messages.at(-1)!.id : null
    return c.json({ peer: actorOf(peer), messages, nextBefore } satisfies DmHistoryResponse)
  })

  app.post('/dm/:address', session, async (c) => {
    const body = await readJson(c)
    const text = textOf(body?.text)
    const clientId = body?.clientId
    if (text === null || typeof clientId !== 'string' || !CLIENT_ID.test(clientId))
      return fail(c, 400, 'bad_request', `Send text of 1 to ${DM_LIMITS.maxChars} characters and a clientId.`)
    const me = c.var.profile
    if (!db.query('select 1 from profiles where id = ?').get(me.id)) return gone(c)
    const peer = peerOf(db, me.id, c.req.param('address'))
    if (typeof peer === 'string') return refuse(c, peer)
    const { message, created } = db.transaction(() => store(db, me.id, peer.id, text, clientId, iso(now())))()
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
