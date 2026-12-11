import { getAddressDecoder } from '@solana/kit'
import type { DemoCrewResponse } from '@tailseek/sdk'
import { Hono } from 'hono'

import type { Deps } from '../app'
import type { ProfileRow } from '../auth/profiles'
import { requireSession, type AuthEnv } from '../auth/sessions'
import type { Sql, Tx } from '../db'
import { fail, iso } from '../http'
import { DEMO_CREW_NAMES, DEMO_NAMES } from '../metrics/demo'

type RoomRow = { id: string; host_profile_id: string; lat: number; lng: number; radius_m: number }

const CREW_SIZE = 3
const FIRST_WAVE_MS = 8_000

const shuffled = <T>(list: readonly T[]) =>
  list
    .map((item) => ({ item, key: Math.random() }))
    .sort((a, b) => a.key - b.key)
    .map(({ item }) => item)

/** The crew in the order of `DEMO_NAMES`: the one order of every response, so the same crew always reads the same. */
const inCrewOrder = (rows: ProfileRow[]) =>
  [...rows].sort((a, b) => DEMO_NAMES.indexOf(a.skr_name ?? '') - DEMO_NAMES.indexOf(b.skr_name ?? ''))

/** A valid base58 32-byte address that no key controls: a demo person never signs anything. */
const randomAddress = (): string => getAddressDecoder().decode(crypto.getRandomValues(new Uint8Array(32)))

/**
 * Seats each crew member that the live room does not hold, as the last steps of the `write` of `tx`. Returns the
 * ones it seated: the caller starts their fixed metrics after the write. If a join fails, the ones it seated leave the
 * live room again, because the write rolls back. No member keeps a position (only pins carry one), and a demo never
 * pins, so no random spot is drawn. The seed (`rooms/seed.ts`) seats its rooms with it too.
 */
export async function seatCrew(
  tx: Tx,
  live: Deps['live'],
  room: Pick<RoomRow, 'id' | 'lat' | 'lng' | 'radius_m'>,
  crew: ProfileRow[],
): Promise<ProfileRow[]> {
  const place = { center: { lat: room.lat, lng: room.lng }, radiusM: room.radius_m }
  const seated: ProfileRow[] = []
  try {
    for (const row of crew) {
      if (live.view(room.id, row.id, '').inRoom) continue
      await live.join(tx, room.id, place, row, null)
      seated.push(row)
    }
  } catch (error) {
    for (const row of seated) live.forget(row.id)
    throw error
  }
  return seated
}

/**
 * `POST /rooms/:id/demo-crew` (spec: demo crew), only with `DEMO_CREW=1`: three fresh demo profiles (preset Open, not
 * verified, fixed holdings from `metrics/demo.ts`) join the open room of the caller, once per room. Only the host, in
 * the room, may call it, so an attendee cannot hide a real event. The room becomes a demo room, which the public list
 * and top tokens leave out unless the feature is on. The whole call is one `write`: it reads the room, sets the demo flag with a conditional
 * update and adds the crew only when that update changed the row, so a second call, also at the same time, adds
 * nobody and answers the same crew. The crew joins the live room last in that write. If a join fails, the crew that
 * already joined leaves the live room again, because the write rolls back; a failure of the commit itself leaves the
 * live room with members that the database does not have, until the room closes. The members have no socket, so
 * they never pin, and the sweep keeps them until the room closes. After a restart the live room has lost them: the
 * next call seats the same crew again. About 8 s after the call that made the crew, one of them waves at the caller,
 * if the feature is still on, it sees the caller (no Ghost, no block) and the pair has no wave yet. Waves back and
 * handshakes are in `social/routes.ts`.
 */
export function demoRoutes({ db, write, env, now, live, metrics, hub, later }: Deps) {
  const app = new Hono<AuthEnv>()

  const crewOf = async (q: Sql, roomId: string) =>
    inCrewOrder(
      await q<ProfileRow[]>`
        select p.* from room_visits v join profiles p on p.id = v.profile_id
        where v.room_id = ${roomId} and p.demo`,
    )

  /** Three fresh demo profiles, each with a visit of the room, in crew order. */
  async function makeCrew(tx: Tx, roomId: string) {
    const crew: ProfileRow[] = []
    for (const name of shuffled(DEMO_CREW_NAMES).slice(0, CREW_SIZE)) {
      const [row] = await tx<ProfileRow[]>`
        insert into profiles (id, address, skr_name, preset, demo, created_at)
        values (${crypto.randomUUID()}, ${randomAddress()}, ${name}, 'open', true, ${iso(now())}) returning *`
      await tx`
        insert into room_visits (profile_id, room_id, first_joined_at, last_preset)
        values (${row.id}, ${roomId}, ${iso(now())}, 'open')`
      crew.push(row)
    }
    return inCrewOrder(crew)
  }

  /**
   * One demo person waves at the caller. The check for an older wave and the insert run in one `write`, so a wave of
   * the caller to the same person, made at that moment, is seen and no pair gets two waves.
   */
  async function waveFirst(roomId: string, callerId: string, crew: ProfileRow[]) {
    if (!env.demoCrew) return
    const sent = await write(async (tx) => {
      const [caller] = await tx<{ address: string }[]>`select address from profiles where id = ${callerId}`
      if (!caller) return null
      for (const demo of shuffled(crew)) {
        if (!live.view(roomId, demo.id, caller.address).member) continue
        const waved = await tx`
          select 1 from waves
          where room_id = ${roomId} and ${demo.id}::text in (from_profile_id, to_profile_id)
            and ${callerId}::text in (from_profile_id, to_profile_id)`
        if (waved.length > 0) continue
        const waveId = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('hex')
        await tx`
          insert into waves (id, room_id, from_profile_id, to_profile_id, status, created_at)
          values (${waveId}, ${roomId}, ${demo.id}, ${callerId}, 'pending', ${iso(now())})`
        return { waveId, from: demo.address }
      }
      return null
    })
    if (sent) hub.send(callerId, { t: 'wave', waveId: sent.waveId, from: sent.from })
  }

  app.post('/rooms/:id/demo-crew', requireSession(db, now), async (c) => {
    const me = c.var.profile
    const notFound = () => fail(c, 404, 'not_found', 'No open room of yours with this ID.')
    if (!env.demoCrew) return notFound()
    const out = await write(async (tx) => {
      const [room] = await tx<RoomRow[]>`
        select id, host_profile_id, lat, lng, radius_m from rooms
        where id = ${c.req.param('id')} and closed_at is null and closes_at > ${iso(now())}`
      if (room?.host_profile_id !== me.id || !live.view(room.id, me.id, '').inRoom) return notFound()
      const marked = await tx`update rooms set demo = true where id = ${room.id} and not demo`
      const made = marked.count > 0
      const crew = made ? await makeCrew(tx, room.id) : await crewOf(tx, room.id)
      return { room, crew, made, seated: await seatCrew(tx, live, room, crew) }
    })
    if (out instanceof Response) return out
    for (const row of out.seated) metrics.start(row.address, (wallet) => live.setMetrics(row.id, wallet))
    if (out.made) later(() => waveFirst(out.room.id, me.id, out.crew), FIRST_WAVE_MS)
    return c.json({ members: out.crew.map((row) => row.address) } satisfies DemoCrewResponse)
  })

  return app
}
