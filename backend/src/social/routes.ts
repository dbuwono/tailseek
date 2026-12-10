import { isSignature } from '@solana/kit'
import type {
  AcceptWaveResponse,
  ConfirmHandshakeResponse,
  Contact,
  HandshakeResponse,
  RoomWave,
  RoomWavesResponse,
  WaveResponse,
  WaveStatus,
} from '@tailseek/sdk'
import { Hono, type Context } from 'hono'

import type { Deps } from '../app'
import { requireSession, type AuthEnv } from '../auth/sessions'
import { fail, guarded, iso, readJson } from '../http'
import { createQuests } from '../quests/quests'
import { addressOfProfile, isBlocked } from './lookup'
import { handshakeMemo, type MemoResult } from './memo'

/** A wave as stored. `declined` stays in the database only: its sender sees it as `pending` until it expires. */
type WaveRow = {
  id: string
  room_id: string
  from_profile_id: string
  to_profile_id: string
  status: WaveStatus | 'declined'
  created_at: string
}
type HandshakeRow = {
  id: string
  room_id: string
  profile_a: string | null
  profile_b: string | null
  memo: string
  signature_a: string | null
  signature_b: string | null
  status: 'waiting' | 'complete'
}

const WAVE_TTL_MS = 10 * 60_000
const MAX_PENDING = 5
const MAX_LISTED = 200
const DEMO_ACCEPT_MS = 2_000

const randomHex = (bytes: number) => Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString('hex')

const MEMO_FAILURES: Record<
  Exclude<MemoResult, 'ok'>,
  [400 | 404 | 502, 'bad_request' | 'tx_not_found' | 'wrong_signer' | 'upstream_error', string]
> = {
  not_found: [404, 'tx_not_found', 'The transaction is not on devnet yet. Try again in a few seconds.'],
  failed: [400, 'bad_request', 'The transaction failed on devnet.'],
  wrong_memo: [400, 'bad_request', 'The transaction does not hold the memo of this handshake.'],
  wrong_signer: [400, 'wrong_signer', 'You did not sign this transaction.'],
  rpc_error: [502, 'upstream_error', 'The devnet RPC did not answer. Try again.'],
}

/**
 * Waves and handshakes (spec 5.8 and 5.10). A wave goes to a member of the same room whom the sender sees on the room
 * card list: never a Ghost, a blocked member or the sender. A Ghost sends no wave, because the wave shows the address
 * of its sender. One pair has one open wave per room, in either direction: a wave back to a person whose wave waits
 * accepts that wave. A sender has at most 5 pending waves, and a wave expires 10 minutes after it was sent. A wave is
 * accepted at once when the target turned auto-approve on and the sender is verified. The target accepts only while
 * it sees the sender's card, so a sender who turned Ghost or left gives out no contact. On acceptance both people get
 * the contact of the other (address, .skr name, meet point). A decline tells the sender nothing: the wave stays
 * `pending` to the sender until it expires, and a new wave to the same person gives the same wave. A socket message
 * can be lost, so `GET /rooms/:id/waves` gives each member its open waves again.
 *
 * A handshake needs an accepted wave of the caller and no block between the two; its memo hides the salt, which stays
 * in `handshakes`. A confirm checks the devnet transaction; a signature counts once, for its signer only. Every check
 * and write after the devnet read runs with no await between them, so two confirms cannot both pass the `tx_used`
 * check, and a block made during the read still stops the confirm. Ceiling: each confirm makes one devnet RPC call,
 * under the rate limit of 120 requests a minute per profile only.
 *
 * A demo person (see `rooms/demo.ts`) plays the other side: it accepts a wave 2 s after it came, while `DEMO_CREW`
 * is still on and with the checks of the accept route, and its side of a handshake is signed from the start with `demo:<handshake id>` (the column is
 * unique), so the handshake completes on the caller's memo alone.
 */
export function socialRoutes(deps: Deps) {
  const { db, env, now, live, hub, memos, later } = deps
  const quests = createQuests(deps)
  const app = new Hono<AuthEnv>()
  const session = requireSession(db, now)
  const since = () => iso(now() - WAVE_TTL_MS)
  const expired = (wave: WaveRow) => Date.parse(wave.created_at) + WAVE_TTL_MS <= now()
  const addressOf = (profileId: string) => addressOfProfile(db, profileId)

  function contact(roomId: string, profileId: string): Contact {
    const row = db.query('select address, skr_name, demo from profiles where id = ?').get(profileId) as {
      address: string
      skr_name: string | null
      demo: number
    }
    return {
      address: row.address,
      skrName: row.skr_name,
      meetPoint: live.meetPoint(roomId, profileId),
      demo: row.demo === 1,
    }
  }

  /** Accepts a pending wave and sends its sender the contact of the target. Returns the contact of the sender. */
  function accept(wave: WaveRow): Contact {
    db.run("update waves set status = 'accepted' where id = ?", [wave.id])
    hub.send(wave.from_profile_id, {
      t: 'wave_accepted',
      waveId: wave.id,
      contact: contact(wave.room_id, wave.to_profile_id),
    })
    return contact(wave.room_id, wave.from_profile_id)
  }

  const blocked = (a: string | null, b: string | null) => isBlocked(db, a, b)

  /** Accepts the wave when it still waits and the target still sees the sender, as the accept route does. */
  function acceptLater(waveId: string) {
    later(
      guarded('demo accept', () => {
        if (!env.demoCrew) return
        const wave = db.query("select * from waves where id = ? and status = 'pending'").get(waveId) as WaveRow | null
        if (!wave || expired(wave) || blocked(wave.from_profile_id, wave.to_profile_id)) return
        if (live.view(wave.room_id, wave.to_profile_id, addressOf(wave.from_profile_id)).member) accept(wave)
      }),
      DEMO_ACCEPT_MS,
    )
  }

  const myWave = (c: Context<AuthEnv>) =>
    db
      .query('select * from waves where id = ? and to_profile_id = ?')
      .get(c.req.param('id') ?? '', c.var.profile.id) as WaveRow | null

  app.post('/rooms/:id/waves', session, async (c) => {
    const body = await readJson(c)
    const to = body?.to
    if (typeof to !== 'string' || to.length > 64)
      return fail(c, 400, 'bad_request', 'Send to: the address of a member.')
    const roomId = c.req.param('id')
    const me = c.var.profile
    const { inRoom, ghost, member } = live.view(roomId, me.id, to)
    if (!inRoom) return fail(c, 403, 'forbidden', 'Join the room first.')
    if (ghost) return fail(c, 403, 'forbidden', 'A Ghost cannot wave. Switch to Social to wave.')
    const target = member
      ? (db.query('select id, auto_approve, demo from profiles where address = ?').get(to) as {
          id: string
          auto_approve: number
          demo: number
        })
      : null
    if (!target || blocked(me.id, target.id)) return fail(c, 404, 'not_found', 'No visible member with this address.')
    const open = db
      .query(
        `select * from waves where room_id = ?
         and ((from_profile_id = ? and to_profile_id = ?) or (from_profile_id = ? and to_profile_id = ?))
         and (status = 'accepted' or created_at > ?) order by created_at desc`,
      )
      .get(roomId, me.id, target.id, target.id, me.id, since()) as WaveRow | null
    const accepted = (waveId: string) =>
      c.json({ waveId, status: 'accepted', contact: contact(roomId, target.id) } satisfies WaveResponse)
    if (open?.status === 'accepted') return accepted(open.id)
    if (open?.from_profile_id === me.id) return c.json({ waveId: open.id, status: 'pending', contact: null })
    if (open?.status === 'pending') {
      accept(open)
      return accepted(open.id)
    }
    const status: WaveStatus = target.auto_approve === 1 && me.sgt_mint !== null ? 'accepted' : 'pending'
    if (status === 'pending') {
      const pending = db
        .query("select count(*) as n from waves where from_profile_id = ? and status = 'pending' and created_at > ?")
        .get(me.id, since()) as { n: number }
      if (pending.n >= MAX_PENDING) return fail(c, 429, 'too_many_waves', 'You have 5 open waves. Wait for an answer.')
    }
    const wave = db
      .query(
        'insert into waves (id, room_id, from_profile_id, to_profile_id, status, created_at) values (?, ?, ?, ?, ?, ?) returning *',
      )
      .get(randomHex(16), roomId, me.id, target.id, status, iso(now())) as WaveRow
    if (status === 'pending') {
      hub.send(target.id, { t: 'wave', waveId: wave.id, from: me.address })
      if (target.demo === 1) acceptLater(wave.id)
      return c.json({ waveId: wave.id, status, contact: null } satisfies WaveResponse)
    }
    hub.send(me.id, { t: 'wave_accepted', waveId: wave.id, contact: contact(roomId, target.id) })
    hub.send(target.id, { t: 'wave_accepted', waveId: wave.id, contact: contact(roomId, me.id) })
    return accepted(wave.id)
  })

  app.get('/rooms/:id/waves', session, (c) => {
    const roomId = c.req.param('id')
    const me = c.var.profile.id
    const rows = db
      .query(
        `select w.*, f.address as from_address, t.address as to_address from waves w
         join profiles f on f.id = w.from_profile_id join profiles t on t.id = w.to_profile_id
         where w.room_id = ? and (w.from_profile_id = ? or w.to_profile_id = ?)
         and (w.status = 'accepted' or w.created_at > ?)
         and not exists (select 1 from blocks k
           where (k.blocker_profile_id = f.id and k.blocked_address = t.address)
              or (k.blocker_profile_id = t.id and k.blocked_address = f.address))
         order by w.created_at desc limit ?`,
      )
      .all(roomId, me, me, since(), MAX_LISTED) as (WaveRow & { from_address: string; to_address: string })[]
    const waves = rows.flatMap((wave): RoomWave[] => {
      if (wave.status === 'declined' && wave.to_profile_id === me) return []
      const other = wave.from_profile_id === me ? wave.to_profile_id : wave.from_profile_id
      const accepted = wave.status === 'accepted'
      return [
        {
          waveId: wave.id,
          from: wave.from_address,
          to: wave.to_address,
          status: accepted ? 'accepted' : 'pending',
          contact: accepted ? contact(roomId, other) : null,
        },
      ]
    })
    return c.json({ waves } satisfies RoomWavesResponse)
  })

  app.post('/waves/:id/accept', session, (c) => {
    const wave = myWave(c)
    if (!wave || wave.status === 'declined' || blocked(wave.from_profile_id, wave.to_profile_id))
      return fail(c, 404, 'not_found', 'No open wave with this ID.')
    if (wave.status === 'accepted')
      return c.json({ contact: contact(wave.room_id, wave.from_profile_id) } satisfies AcceptWaveResponse)
    if (!live.view(wave.room_id, wave.to_profile_id, addressOf(wave.from_profile_id)).member)
      return fail(c, 404, 'not_found', 'No open wave with this ID.')
    if (expired(wave)) return fail(c, 410, 'wave_expired', 'This wave is older than 10 minutes.')
    return c.json({ contact: accept(wave) } satisfies AcceptWaveResponse)
  })

  app.post('/waves/:id/decline', session, (c) => {
    const wave = myWave(c)
    if (!wave) return fail(c, 404, 'not_found', 'No wave with this ID.')
    db.run("update waves set status = 'declined' where id = ? and status = 'pending'", [wave.id])
    return c.body(null, 204)
  })

  app.post('/handshakes', session, async (c) => {
    const body = await readJson(c)
    const waveId = typeof body?.waveId === 'string' ? body.waveId : ''
    const me = c.var.profile.id
    const wave = db
      .query("select * from waves where id = ? and status = 'accepted' and (from_profile_id = ? or to_profile_id = ?)")
      .get(waveId, me, me) as WaveRow | null
    if (!wave || blocked(wave.from_profile_id, wave.to_profile_id))
      return fail(c, 404, 'not_found', 'No accepted wave of yours with this ID.')
    const found = db.query('select * from handshakes where wave_id = ?').get(wave.id) as HandshakeRow | null
    if (found) return c.json({ handshakeId: found.id, memo: found.memo } satisfies HandshakeResponse)
    const salt = randomHex(16)
    const memo = handshakeMemo(wave.room_id, addressOf(wave.from_profile_id), addressOf(wave.to_profile_id), salt)
    const id = randomHex(16)
    const demo = (profileId: string) =>
      db.query('select 1 from profiles where id = ? and demo = 1').get(profileId) ? `demo:${id}` : null
    const row = db
      .query(
        `insert into handshakes (id, wave_id, room_id, profile_a, profile_b, salt, memo, signature_a, signature_b, status, created_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, 'waiting', ?) returning *`,
      )
      .get(
        id,
        wave.id,
        wave.room_id,
        wave.from_profile_id,
        wave.to_profile_id,
        salt,
        memo,
        demo(wave.from_profile_id),
        demo(wave.to_profile_id),
        iso(now()),
      ) as HandshakeRow
    return c.json({ handshakeId: row.id, memo: row.memo } satisfies HandshakeResponse)
  })

  app.post('/handshakes/:id/confirm', session, async (c) => {
    const body = await readJson(c)
    const signature = body?.txSignature
    if (typeof signature !== 'string' || !isSignature(signature))
      return fail(c, 400, 'bad_request', 'Send txSignature: the base58 signature of your memo transaction.')
    const me = c.var.profile
    const read = () => {
      const row = db
        .query('select * from handshakes where id = ? and (profile_a = ? or profile_b = ?)')
        .get(c.req.param('id'), me.id, me.id) as HandshakeRow | null
      return row && !blocked(row.profile_a, row.profile_b) ? row : null
    }
    const used = () =>
      db.query('select 1 from handshakes where signature_a = ? or signature_b = ?').get(signature, signature) !== null
    const before = read()
    if (!before) return fail(c, 404, 'not_found', 'No handshake of yours with this ID.')
    const column = before.profile_a === me.id ? 'signature_a' : 'signature_b'
    if (before[column] !== null) return c.json({ status: before.status } satisfies ConfirmHandshakeResponse)
    if (used()) return fail(c, 409, 'tx_used', 'This transaction already counted for a handshake.')
    const result = await memos(signature, before.memo, me.address)
    if (result !== 'ok') {
      const [status, error, message] = MEMO_FAILURES[result]
      return fail(c, status, error, message)
    }
    const row = read()
    if (!row) return fail(c, 404, 'not_found', 'No handshake of yours with this ID.')
    if (row[column] !== null) return c.json({ status: row.status } satisfies ConfirmHandshakeResponse)
    if (used()) return fail(c, 409, 'tx_used', 'This transaction already counted for a handshake.')
    const other = column === 'signature_a' ? row.signature_b : row.signature_a
    const status = other !== null ? 'complete' : 'waiting'
    const notes = db.transaction(() => {
      db.run(`update handshakes set ${column} = ?, status = ? where id = ?`, [signature, status, row.id])
      return status === 'complete' ? quests.onHandshake(row) : []
    })()
    for (const profileId of [row.profile_a, row.profile_b])
      if (profileId) hub.send(profileId, { t: 'handshake', handshakeId: row.id, status })
    for (const { profileId, message } of notes) hub.send(profileId, message)
    return c.json({ status } satisfies ConfirmHandshakeResponse)
  })

  return app
}
