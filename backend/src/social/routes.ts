import { isSignature } from '@solana/kit'
import type {
  AcceptWaveResponse,
  ConfirmHandshakeResponse,
  Contact,
  HandshakeResponse,
  HandshakeStatus,
  RoomWave,
  RoomWavesResponse,
  WaveResponse,
  WaveStatus,
} from '@tailseek/sdk'
import { Hono, type Context } from 'hono'

import type { Deps } from '../app'
import { requireSession, type AuthEnv } from '../auth/sessions'
import type { Sql, Tx } from '../db'
import { fail, iso, readJson } from '../http'
import { createQuests, type Note } from '../quests/quests'
import { addressOfProfile, isBlocked } from './lookup'
import { handshakeMemo, type MemoResult } from './memo'

/** A wave as stored. `declined` stays in the database only: its sender sees it as `pending` until it expires. */
type WaveRow = {
  id: string
  room_id: string
  from_profile_id: string
  to_profile_id: string
  status: WaveStatus | 'declined'
  created_at: Date
}
type HandshakeRow = {
  id: string
  room_id: string
  profile_a: string | null
  profile_b: string | null
  memo: string
  signature_a: string | null
  signature_b: string | null
  status: HandshakeStatus
}
/** What a wave write decided: the answer, the socket messages to send after it, and a new wave to a demo person. */
type Waved = {
  response: WaveResponse
  notes: Note[]
  demo?: string
  accepted?: string
  waved?: string
  approved?: string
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
  not_found: [404, 'tx_not_found', 'The transaction is not onchain yet. Try again in a few seconds.'],
  failed: [400, 'bad_request', 'The transaction failed onchain.'],
  wrong_memo: [400, 'bad_request', 'The transaction does not hold the memo of this handshake.'],
  wrong_signer: [400, 'wrong_signer', 'You did not sign this transaction.'],
  rpc_error: [502, 'upstream_error', 'The Solana RPC did not answer. Try again.'],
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
 * Each route that writes runs its checks and its writes in one `write`, and sends its socket messages after the write
 * commits. Thus two waves of one pair at the same time make one wave, a sixth pending wave cannot pass the cap, two
 * accepts send one `wave_accepted`, and two handshake starts for one wave give one handshake.
 *
 * A handshake needs an accepted wave of the caller and no block between the two; its memo hides the salt, which stays
 * in `handshakes`. A confirm checks the transaction on `SOLANA_CLUSTER` before its write, never in it. The write then reads the
 * handshake again, so two confirms cannot both pass the `tx_used` check, a block made during the read still stops
 * the confirm, and two sides that confirm at the same time end `complete`. Ceiling: each confirm makes one RPC
 * call, under the rate limit of 120 requests a minute per profile only.
 *
 * A demo person (see `rooms/demo.ts`) plays the other side: it accepts a wave 2 s after it came, while `DEMO_CREW` is
 * still on and with the checks of the accept route, and its side of a handshake is signed from the start with
 * `demo:<handshake id>` (the column is unique), so the handshake completes on the caller's memo alone.
 */
export function socialRoutes(deps: Deps) {
  const { db, write, env, now, live, hub, memos, later, push } = deps
  const quests = createQuests(deps)
  const app = new Hono<AuthEnv>()
  const session = requireSession(db, now)
  const since = () => iso(now() - WAVE_TTL_MS)
  const expired = (wave: WaveRow) => wave.created_at.getTime() + WAVE_TTL_MS <= now()
  const named = ({ address, skr_name }: { address: string; skr_name: string | null }) => ({
    address,
    skrName: skr_name,
  })
  const deliver = (notes: Note[]) => {
    for (const { profileId, message } of notes) hub.send(profileId, message)
  }

  async function contact(q: Sql, roomId: string, profileId: string): Promise<Contact> {
    const [row] = await q<{ address: string; skr_name: string | null; demo: boolean }[]>`
      select address, skr_name, demo from profiles where id = ${profileId}`
    return {
      address: row!.address,
      skrName: row!.skr_name,
      meetPoint: live.meetPoint(roomId, profileId),
      demo: row!.demo,
    }
  }

  /**
   * Accepts the wave only while it is pending. Returns the `wave_accepted` message for its sender, with the contact of
   * the target, or no message when the update changed no row. The caller sends it after the write.
   */
  async function accept(tx: Tx, wave: WaveRow): Promise<Note[]> {
    const updated = await tx`update waves set status = 'accepted' where id = ${wave.id} and status = 'pending'`
    if (updated.count === 0) return []
    const target = await contact(tx, wave.room_id, wave.to_profile_id)
    return [{ profileId: wave.from_profile_id, message: { t: 'wave_accepted', waveId: wave.id, contact: target } }]
  }

  /** Accepts the wave when it still waits and the target still sees the sender, as the accept route does. */
  function acceptLater(waveId: string) {
    later(async () => {
      if (!env.demoCrew) return
      const out = await write(async (tx) => {
        const [wave] = await tx<WaveRow[]>`select * from waves where id = ${waveId} and status = 'pending'`
        if (!wave || expired(wave) || (await isBlocked(tx, wave.from_profile_id, wave.to_profile_id))) return null
        const sender = await addressOfProfile(tx, wave.from_profile_id)
        if (!live.view(wave.room_id, wave.to_profile_id, sender).member) return null
        const notes = await accept(tx, wave)
        return { notes, wave, demo: await contact(tx, wave.room_id, wave.to_profile_id) }
      })
      if (!out) return
      deliver(out.notes)
      if (out.notes.length > 0)
        push.waveAccepted(
          out.wave.from_profile_id,
          { address: out.demo.address, skrName: out.demo.skrName },
          out.wave.room_id,
        )
    }, DEMO_ACCEPT_MS)
  }

  const myWave = async (q: Sql, c: Context<AuthEnv>) =>
    (
      await q<WaveRow[]>`
        select * from waves where id = ${c.req.param('id') ?? ''} and to_profile_id = ${c.var.profile.id}`
    )[0] ?? null

  app.post('/rooms/:id/waves', session, async (c) => {
    const body = await readJson(c)
    const to = body?.to
    if (typeof to !== 'string' || to.length > 64)
      return fail(c, 400, 'bad_request', 'Send to: the address of a member.')
    const roomId = c.req.param('id')
    const me = c.var.profile
    const out = await write(async (tx): Promise<Response | Waved> => {
      const { inRoom, ghost, member } = live.view(roomId, me.id, to)
      if (!inRoom) return fail(c, 403, 'forbidden', 'Join the room first.')
      if (ghost) return fail(c, 403, 'forbidden', 'A Ghost cannot wave. Switch to Social to wave.')
      const [target] = member
        ? await tx<{ id: string; auto_approve: boolean; demo: boolean }[]>`
            select id, auto_approve, demo from profiles where address = ${to}`
        : []
      if (!target || (await isBlocked(tx, me.id, target.id)))
        return fail(c, 404, 'not_found', 'No visible member with this address.')
      const [open] = await tx<WaveRow[]>`
        select * from waves where room_id = ${roomId}
        and ((from_profile_id = ${me.id} and to_profile_id = ${target.id})
          or (from_profile_id = ${target.id} and to_profile_id = ${me.id}))
        and (status = 'accepted' or created_at > ${since()}) order by created_at desc limit 1`
      const accepted = async (waveId: string, notes: Note[] = []) => ({
        response: { waveId, status: 'accepted' as const, contact: await contact(tx, roomId, target.id) },
        notes,
      })
      if (open?.status === 'accepted') return accepted(open.id)
      if (open?.from_profile_id === me.id)
        return { response: { waveId: open.id, status: 'pending', contact: null }, notes: [] }
      if (open?.status === 'pending') {
        const notes = await accept(tx, open)
        return { ...(await accepted(open.id, notes)), accepted: notes.length > 0 ? open.from_profile_id : undefined }
      }
      const status: WaveStatus = target.auto_approve && me.sgt_mint !== null ? 'accepted' : 'pending'
      if (status === 'pending') {
        const [pending] = await tx<{ n: number }[]>`
          select count(*)::int as n from waves
          where from_profile_id = ${me.id} and status = 'pending' and created_at > ${since()}`
        if (pending!.n >= MAX_PENDING)
          return fail(c, 429, 'too_many_waves', 'You have 5 open waves. Wait for an answer.')
      }
      const waveId = randomHex(16)
      await tx`
        insert into waves (id, room_id, from_profile_id, to_profile_id, status, created_at)
        values (${waveId}, ${roomId}, ${me.id}, ${target.id}, ${status}, ${iso(now())})`
      if (status === 'pending')
        return {
          response: { waveId, status, contact: null },
          notes: [{ profileId: target.id, message: { t: 'wave', waveId, from: me.address } }],
          demo: target.demo ? waveId : undefined,
          waved: target.id,
        }
      const theirs = await contact(tx, roomId, target.id)
      const mine = await contact(tx, roomId, me.id)
      return {
        response: { waveId, status, contact: theirs },
        notes: [
          { profileId: me.id, message: { t: 'wave_accepted', waveId, contact: theirs } },
          { profileId: target.id, message: { t: 'wave_accepted', waveId, contact: mine } },
        ],
        approved: target.id,
      }
    })
    if (out instanceof Response) return out
    deliver(out.notes)
    if (out.waved) push.wave(out.waved, named(me), roomId)
    if (out.approved) push.waveApproved(out.approved, named(me), roomId)
    if (out.accepted) push.waveAccepted(out.accepted, named(me), roomId)
    if (out.demo) acceptLater(out.demo)
    return c.json(out.response satisfies WaveResponse)
  })

  app.get('/rooms/:id/waves', session, async (c) => {
    const roomId = c.req.param('id')
    const me = c.var.profile.id
    const rows = await db<(WaveRow & { from_address: string; to_address: string; sealed: boolean })[]>`
      select w.*, f.address as from_address, t.address as to_address,
        exists (select 1 from handshakes h where h.wave_id = w.id and h.status = 'complete') as sealed
      from waves w
      join profiles f on f.id = w.from_profile_id join profiles t on t.id = w.to_profile_id
      where w.room_id = ${roomId} and (w.from_profile_id = ${me} or w.to_profile_id = ${me})
      and (w.status = 'accepted' or w.created_at > ${since()})
      and not exists (select 1 from blocks k
        where (k.blocker_profile_id = f.id and k.blocked_address = t.address)
           or (k.blocker_profile_id = t.id and k.blocked_address = f.address))
      order by w.created_at desc limit ${MAX_LISTED}`
    const waves = await Promise.all(
      rows
        .filter((wave) => !(wave.status === 'declined' && wave.to_profile_id === me))
        .map(async (wave): Promise<RoomWave> => {
          const other = wave.from_profile_id === me ? wave.to_profile_id : wave.from_profile_id
          const accepted = wave.status === 'accepted'
          return {
            waveId: wave.id,
            from: wave.from_address,
            to: wave.to_address,
            status: accepted ? 'accepted' : 'pending',
            contact: accepted ? await contact(db, roomId, other) : null,
            ...(wave.sealed ? { sealed: true } : {}),
          }
        }),
    )
    return c.json({ waves } satisfies RoomWavesResponse)
  })

  app.post('/waves/:id/accept', session, async (c) => {
    const out = await write(async (tx) => {
      const wave = await myWave(tx, c)
      if (!wave || wave.status === 'declined' || (await isBlocked(tx, wave.from_profile_id, wave.to_profile_id)))
        return fail(c, 404, 'not_found', 'No open wave with this ID.')
      const sender = await contact(tx, wave.room_id, wave.from_profile_id)
      if (wave.status === 'accepted')
        return { contact: sender, notes: [], from: wave.from_profile_id, roomId: wave.room_id }
      if (!live.view(wave.room_id, wave.to_profile_id, sender.address).member)
        return fail(c, 404, 'not_found', 'No open wave with this ID.')
      if (expired(wave)) return fail(c, 410, 'wave_expired', 'This wave is older than 10 minutes.')
      return { contact: sender, notes: await accept(tx, wave), from: wave.from_profile_id, roomId: wave.room_id }
    })
    if (out instanceof Response) return out
    deliver(out.notes)
    if (out.notes.length > 0) push.waveAccepted(out.from, named(c.var.profile), out.roomId)
    return c.json({ contact: out.contact } satisfies AcceptWaveResponse)
  })

  app.post('/waves/:id/decline', session, async (c) => {
    const out = await write(async (tx) => {
      const wave = await myWave(tx, c)
      if (!wave) return fail(c, 404, 'not_found', 'No wave with this ID.')
      await tx`update waves set status = 'declined' where id = ${wave.id} and status = 'pending'`
      return null
    })
    return out ?? c.body(null, 204)
  })

  app.post('/handshakes', session, async (c) => {
    const body = await readJson(c)
    const waveId = typeof body?.waveId === 'string' ? body.waveId : ''
    const me = c.var.profile.id
    const out = await write(async (tx) => {
      const [wave] = await tx<WaveRow[]>`
        select * from waves where id = ${waveId} and status = 'accepted'
        and (from_profile_id = ${me} or to_profile_id = ${me})`
      if (!wave || (await isBlocked(tx, wave.from_profile_id, wave.to_profile_id)))
        return fail(c, 404, 'not_found', 'No accepted wave of yours with this ID.')
      const [found] = await tx<
        { id: string; memo: string }[]
      >`select id, memo from handshakes where wave_id = ${wave.id}`
      if (found) return found
      const [people] = await tx<{ from_address: string; from_demo: boolean; to_address: string; to_demo: boolean }[]>`
        select f.address as from_address, f.demo as from_demo, t.address as to_address, t.demo as to_demo
        from profiles f, profiles t where f.id = ${wave.from_profile_id} and t.id = ${wave.to_profile_id}`
      const id = randomHex(16)
      const salt = randomHex(16)
      const memo = handshakeMemo(wave.room_id, people!.from_address, people!.to_address, salt)
      await tx`
        insert into handshakes
          (id, wave_id, room_id, profile_a, profile_b, salt, memo, signature_a, signature_b, status, created_at)
        values (${id}, ${wave.id}, ${wave.room_id}, ${wave.from_profile_id}, ${wave.to_profile_id}, ${salt}, ${memo},
                ${people!.from_demo ? `demo:${id}` : null}, ${people!.to_demo ? `demo:${id}` : null}, 'waiting',
                ${iso(now())})`
      return { id, memo }
    })
    if (out instanceof Response) return out
    return c.json({ handshakeId: out.id, memo: out.memo } satisfies HandshakeResponse)
  })

  app.post('/handshakes/:id/confirm', session, async (c) => {
    const body = await readJson(c)
    const signature = body?.txSignature
    if (typeof signature !== 'string' || !isSignature(signature))
      return fail(c, 400, 'bad_request', 'Send txSignature: the base58 signature of your memo transaction.')
    const me = c.var.profile
    const read = async (q: Sql) => {
      const [row] = await q<HandshakeRow[]>`
        select * from handshakes where id = ${c.req.param('id')} and (profile_a = ${me.id} or profile_b = ${me.id})`
      return row && !(await isBlocked(q, row.profile_a, row.profile_b)) ? row : null
    }
    const used = async (q: Sql) =>
      (await q`select 1 from handshakes where signature_a = ${signature} or signature_b = ${signature} limit 1`)
        .length > 0
    const columnOf = (row: HandshakeRow) => (row.profile_a === me.id ? 'signature_a' : 'signature_b')
    const before = await read(db)
    if (!before) return fail(c, 404, 'not_found', 'No handshake of yours with this ID.')
    if (before[columnOf(before)] !== null) return c.json({ status: before.status } satisfies ConfirmHandshakeResponse)
    if (await used(db)) return fail(c, 409, 'tx_used', 'This transaction already counted for a handshake.')
    const result = await memos(signature, before.memo, me.address)
    if (result !== 'ok') {
      const [status, error, message] = MEMO_FAILURES[result]
      return fail(c, status, error, message)
    }
    const out = await write(async (tx) => {
      const row = await read(tx)
      if (!row) return fail(c, 404, 'not_found', 'No handshake of yours with this ID.')
      const column = columnOf(row)
      if (row[column] !== null) return { status: row.status, notes: [], partner: null, roomId: row.room_id }
      if (await used(tx)) return fail(c, 409, 'tx_used', 'This transaction already counted for a handshake.')
      const other = column === 'signature_a' ? row.signature_b : row.signature_a
      const status: HandshakeStatus = other !== null ? 'complete' : 'waiting'
      await tx`update handshakes set ${tx(column)} = ${signature}, status = ${status} where id = ${row.id}`
      const told = [row.profile_a, row.profile_b].flatMap((profileId): Note[] =>
        profileId ? [{ profileId, message: { t: 'handshake', handshakeId: row.id, status } }] : [],
      )
      const partner = column === 'signature_a' ? row.profile_b : row.profile_a
      const notes = [...told, ...(status === 'complete' ? await quests.onHandshake(tx, row) : [])]
      return { status, notes, partner: status === 'complete' ? partner : null, roomId: row.room_id }
    })
    if (out instanceof Response) return out
    deliver(out.notes)
    if (out.partner) push.handshake(out.partner, named(me), out.roomId)
    return c.json({ status: out.status } satisfies ConfirmHandshakeResponse)
  })

  return app
}
