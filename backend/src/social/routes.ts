import type { AcceptWaveResponse, Contact, RoomWave, RoomWavesResponse, WaveResponse, WaveStatus } from '@tailseek/sdk'
import { Hono, type Context } from 'hono'

import type { Deps } from '../app'
import { requireSession, type AuthEnv } from '../auth/sessions'
import { fail, iso, readJson } from '../http'

/** A wave as stored. `declined` stays in the database only: its sender sees it as `pending` until it expires. */
type WaveRow = {
  id: string
  room_id: string
  from_profile_id: string
  to_profile_id: string
  status: WaveStatus | 'declined'
  created_at: string
}
const WAVE_TTL_MS = 10 * 60_000
const MAX_PENDING = 5
const MAX_LISTED = 200

const randomHex = (bytes: number) => Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString('hex')

/**
 * Waves (spec 5.8). A wave goes to a member of the same room whom the sender sees on the room card list: never a
 * Ghost, a blocked member or the sender. A Ghost sends no wave, because the wave shows the address
 * of its sender. One pair has one open wave per room, in either direction: a wave back to a person whose wave waits
 * accepts that wave. A sender has at most 5 pending waves, and a wave expires 10 minutes after it was sent. A wave is
 * accepted at once when the target turned auto-approve on and the sender is verified. The target accepts only while
 * it sees the sender's card, so a sender who turned Ghost or left gives out no contact. On acceptance both people get
 * the contact of the other (address, .skr name, meet point). A decline tells the sender nothing: the wave stays
 * `pending` to the sender until it expires, and a new wave to the same person gives the same wave. A socket message
 * can be lost, so `GET /rooms/:id/waves` gives each member its open waves again.
 */
export function socialRoutes({ db, now, live, hub }: Deps) {
  const app = new Hono<AuthEnv>()
  const session = requireSession(db, now)
  const since = () => iso(now() - WAVE_TTL_MS)
  const expired = (wave: WaveRow) => Date.parse(wave.created_at) + WAVE_TTL_MS <= now()
  const addressOf = (profileId: string) =>
    (db.query('select address from profiles where id = ?').get(profileId) as { address: string }).address

  function contact(roomId: string, profileId: string): Contact {
    const row = db.query('select address, skr_name from profiles where id = ?').get(profileId) as {
      address: string
      skr_name: string | null
    }
    return { address: row.address, skrName: row.skr_name, meetPoint: live.meetPoint(roomId, profileId) }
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

  const blocked = (a: string | null, b: string | null) =>
    db
      .query(
        `select 1 from blocks k join profiles p on p.id = ? join profiles q on q.id = ?
         where (k.blocker_profile_id = p.id and k.blocked_address = q.address)
            or (k.blocker_profile_id = q.id and k.blocked_address = p.address)`,
      )
      .get(a, b) !== null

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
      ? (db.query('select id, auto_approve from profiles where address = ?').get(to) as {
          id: string
          auto_approve: number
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
         and (w.status = 'accepted' or w.created_at > ?) order by w.created_at desc limit ?`,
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

  return app
}
