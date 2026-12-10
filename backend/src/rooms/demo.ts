import { getAddressDecoder } from '@solana/kit'
import type { DemoCrewResponse } from '@tailseek/sdk'
import { Hono } from 'hono'

import type { Deps } from '../app'
import type { ProfileRow } from '../auth/profiles'
import { requireSession, type AuthEnv } from '../auth/sessions'
import { fail, guarded, iso } from '../http'
import { DEMO_NAMES } from '../metrics/demo'

type RoomRow = { id: string; host_profile_id: string; lat: number; lng: number; radius_m: number; demo: number }

const CREW_SIZE = 3
const FIRST_WAVE_MS = 8_000

const shuffled = <T>(list: readonly T[]) =>
  list
    .map((item) => ({ item, key: Math.random() }))
    .sort((a, b) => a.key - b.key)
    .map(({ item }) => item)

/** A valid base58 32-byte address that no key controls: a demo person never signs anything. */
const randomAddress = (): string => getAddressDecoder().decode(crypto.getRandomValues(new Uint8Array(32)))

/**
 * Seats each crew member that the live room does not hold, with its fixed metrics. The seed (`rooms/seed.ts`) seats
 * its rooms with it too.
 */
export function seatCrew(
  { live, metrics }: Pick<Deps, 'live' | 'metrics'>,
  room: Pick<RoomRow, 'id' | 'lat' | 'lng' | 'radius_m'>,
  crew: ProfileRow[],
) {
  // ponytail: no member keeps a position (only pins carry one), and a demo never pins, so no random spot is drawn.
  const place = { center: { lat: room.lat, lng: room.lng }, radiusM: room.radius_m }
  for (const row of crew) {
    if (live.view(room.id, row.id, '').inRoom) continue
    live.join(room.id, place, row, null)
    metrics.start(row.address, (wallet) => live.setMetrics(row.id, wallet))
  }
}

/**
 * `POST /rooms/:id/demo-crew` (spec: demo crew), only with `DEMO_CREW=1`: three fresh demo profiles (preset Open, not
 * verified, fixed holdings from `metrics/demo.ts`) join the open room of the caller, once per room. Only the host, in
 * the room, may call it, so an attendee cannot hide a real event. The room becomes a demo room, which the public list
 * and top tokens leave out unless the feature is on. About 8 s later one of them waves at the caller, if the feature is still on, it sees
 * the caller (no Ghost, no block) and the pair has no wave yet. The members have no socket, so they never pin, and
 * the sweep keeps them until the room closes. After a restart the live room has lost them: the next call seats the
 * same crew again. Waves back and handshakes are in `social/routes.ts`.
 */
export function demoRoutes(deps: Deps) {
  const { db, env, now, live, hub, later } = deps
  const app = new Hono<AuthEnv>()

  const crewOf = (roomId: string) =>
    db
      .query(
        `select p.* from room_visits v join profiles p on p.id = v.profile_id
         where v.room_id = ? and p.demo = 1 order by p.rowid`,
      )
      .all(roomId) as ProfileRow[]

  function waveFirst(roomId: string, callerId: string, crew: ProfileRow[]) {
    if (!env.demoCrew) return
    const caller = db.query('select address from profiles where id = ?').get(callerId) as { address: string } | null
    if (!caller) return
    for (const demo of shuffled(crew)) {
      if (!live.view(roomId, demo.id, caller.address).member) continue
      const waved = db
        .query(
          'select 1 from waves where room_id = ?1 and ?2 in (from_profile_id, to_profile_id) and ?3 in (from_profile_id, to_profile_id)',
        )
        .get(roomId, demo.id, callerId)
      if (waved) continue
      const waveId = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('hex')
      db.run(
        "insert into waves (id, room_id, from_profile_id, to_profile_id, status, created_at) values (?, ?, ?, ?, 'pending', ?)",
        [waveId, roomId, demo.id, callerId, iso(now())],
      )
      hub.send(callerId, { t: 'wave', waveId, from: demo.address })
      return
    }
  }

  app.post('/rooms/:id/demo-crew', requireSession(db, now), (c) => {
    const me = c.var.profile
    const room = db
      .query(
        'select id, host_profile_id, lat, lng, radius_m, demo from rooms where id = ? and closed_at is null and closes_at > ?',
      )
      .get(c.req.param('id'), iso(now())) as RoomRow | null
    if (!env.demoCrew || room?.host_profile_id !== me.id || !live.view(room.id, me.id, '').inRoom)
      return fail(c, 404, 'not_found', 'No open room of yours with this ID.')
    if (room.demo === 1) {
      const crew = crewOf(room.id)
      seatCrew(deps, room, crew)
      return c.json({ members: crew.map((row) => row.address) } satisfies DemoCrewResponse)
    }

    const crew = db.transaction(() => {
      db.run('update rooms set demo = 1 where id = ?', [room.id])
      return shuffled(DEMO_NAMES)
        .slice(0, CREW_SIZE)
        .map((name) => {
          const row = db
            .query(
              `insert into profiles (id, address, skr_name, preset, demo, created_at)
               values (?, ?, ?, 'open', 1, ?) returning *`,
            )
            .get(crypto.randomUUID(), randomAddress(), name, iso(now())) as ProfileRow
          db.run(
            "insert into room_visits (profile_id, room_id, first_joined_at, last_preset) values (?, ?, ?, 'open')",
            [row.id, room.id, iso(now())],
          )
          return row
        })
    })()
    seatCrew(deps, room, crew)
    later(
      guarded('demo wave', () => waveFirst(room.id, me.id, crew)),
      FIRST_WAVE_MS,
    )
    return c.json({ members: crew.map((row) => row.address) } satisfies DemoCrewResponse)
  })

  return app
}
