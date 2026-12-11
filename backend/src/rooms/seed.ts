import { getAddressDecoder } from '@solana/kit'
import type { LatLng } from '@tailseek/sdk'
import { createHash } from 'node:crypto'

import type { Deps } from '../app'
import type { ProfileRow } from '../auth/profiles'
import type { Tx } from '../db'
import { iso } from '../http'
import { handshakeMemo } from '../social/memo'
import { seatCrew } from './demo'

const OPEN_MS = 7 * 86_400_000
const METERS_PER_DEGREE = 111_320

/**
 * The seeded rooms: metres east and north of the seed point, a radius and a crew from `DEMO_WALLETS`. The first sits
 * on the point, wide enough to join from there. Each room's Shared Bag has at least two tokens of 3 holders; BONK tops
 * two rooms and WIF and POPCAT one each, so BONK leads the IRL Index and a token filter on the map picks rooms out.
 */
const ROOMS = [
  {
    name: 'DEMO · Solana Builders Breakfast',
    description: 'Coffee, nasi uduk and quick demos before the day starts. Bring what you shipped this week.',
    dxM: 0,
    dyM: 0,
    radiusM: 300,
    crew: ['kai', 'dewa', 'raka', 'mira'],
  },
  {
    name: 'DEMO · Seeker Owners Meetup',
    description: 'Seeker owners swap dApp Store finds, Genesis Token perks and setup tips. New owners welcome.',
    dxM: 900,
    dyM: 600,
    radiusM: 150,
    crew: ['sari', 'ayu', 'budi', 'raka'],
  },
  {
    name: 'DEMO · DeFi Night Market',
    description: 'Street food and LP talk. Compare yields, trade war stories, find a co-founder.',
    dxM: -700,
    dyM: 1100,
    radiusM: 150,
    crew: ['nara', 'tara', 'kai', 'gilang'],
  },
  {
    name: 'DEMO · Hacker House Mixer',
    description: 'Open house for builders in town for the hackathon. Pitch your idea, find a team, stay for the jam.',
    dxM: 400,
    dyM: -1300,
    radiusM: 150,
    crew: ['dewa', 'gilang', 'nara', 'mira'],
  },
]

/** The demo people `DEMO_SEED_FOR` has met, by room. None in the first room, so a live wave there still works. */
const MET: [room: number, name: string][] = [
  [1, 'sari'],
  [1, 'ayu'],
  [2, 'tara'],
  [3, 'gilang'],
]

/** 32 bytes from a fixed label: the same IDs and addresses on every boot, so a restart finds its rows. */
const fixed = (label: string) => createHash('sha256').update(`tailseek-demo-seed|${label}`).digest()
const fixedId = (label: string) => fixed(label).toString('hex', 0, 16)
const ROOM_IDS = ROOMS.map((_, i) => fixedId(`room:${i}`))

/** ponytail: a flat projection, exact enough within 2 km away from the poles. */
const offset = (p: LatLng, dxM: number, dyM: number): LatLng => ({
  lat: p.lat + dyM / METERS_PER_DEGREE,
  lng: p.lng + dxM / (METERS_PER_DEGREE * Math.cos((p.lat * Math.PI) / 180)),
})

type Seeded = { room: { id: string; lat: number; lng: number; radius_m: number }; crew: ProfileRow[] }

/** The rooms and their crews, upserted, so a second boot finds the same rows and opens the rooms again. */
async function upsertRooms(tx: Tx, point: LatLng, at: string, closesAt: string): Promise<Seeded[]> {
  const rooms: Seeded[] = []
  for (const [i, spec] of ROOMS.entries()) {
    const crew: ProfileRow[] = []
    for (const name of spec.crew) {
      const [row] = await tx<ProfileRow[]>`
        insert into profiles (id, address, skr_name, preset, demo, created_at)
        values (${crypto.randomUUID()}, ${getAddressDecoder().decode(fixed(`person:${i}:${name}`))}, ${`${name}.demo`},
                'open', true, ${at})
        on conflict (address) do update set skr_name = excluded.skr_name returning *`
      crew.push(row!)
    }
    const { lat, lng } = offset(point, spec.dxM, spec.dyM)
    const room = { id: ROOM_IDS[i]!, lat, lng, radius_m: spec.radiusM }
    await tx`
      insert into rooms (id, host_profile_id, name, description, lat, lng, radius_m, is_public, created_at, closes_at, demo)
      values (${room.id}, ${crew[0]!.id}, ${spec.name}, ${spec.description}, ${lat}, ${lng}, ${spec.radiusM}, true, ${at},
              ${closesAt}, true)
      on conflict (id) do update set name = excluded.name, description = excluded.description, lat = excluded.lat,
        lng = excluded.lng, radius_m = excluded.radius_m, closes_at = excluded.closes_at, closed_at = null`
    for (const row of crew)
      await tx`
        insert into room_visits (profile_id, room_id, first_joined_at, last_preset)
        values (${row.id}, ${room.id}, ${at}, 'open') on conflict do nothing`
    rooms.push({ room, crew })
  }
  return rooms
}

/**
 * An accepted wave and a complete handshake of `me` with each of `MET`, both sides marked `demo:<handshake id>`,
 * and a visit of their rooms for the recap. Every insert skips a row that is there, so a second boot adds nothing.
 */
async function meet(tx: Tx, me: ProfileRow, rooms: Seeded[], at: string) {
  for (const [i, name] of MET) {
    const { room, crew } = rooms[i]!
    const demo = crew.find((row) => row.skr_name === `${name}.demo`)!
    const waveId = fixedId(`wave:${room.id}:${demo.id}:${me.id}`)
    const id = fixedId(`handshake:${waveId}`)
    const salt = fixedId(`salt:${id}`)
    await tx`
      insert into waves (id, room_id, from_profile_id, to_profile_id, status, created_at)
      values (${waveId}, ${room.id}, ${demo.id}, ${me.id}, 'accepted', ${at}) on conflict do nothing`
    await tx`
      insert into handshakes (id, wave_id, room_id, profile_a, profile_b, salt, memo, signature_a, signature_b, status,
                              created_at)
      values (${id}, ${waveId}, ${room.id}, ${demo.id}, ${me.id}, ${salt},
              ${handshakeMemo(room.id, demo.address, me.address, salt)}, ${`demo:${id}`}, ${`demo:${id}`}, 'complete', ${at})
      on conflict do nothing`
    await tx`
      insert into room_visits (profile_id, room_id, first_joined_at, last_preset)
      values (${me.id}, ${room.id}, ${at}, ${me.preset}) on conflict do nothing`
    await tx`
      insert into badges (profile_id, badge_id, earned_at) values (${demo.id}, 'first-handshake', ${at})
      on conflict do nothing`
  }
}

/**
 * The demo seed (`DEMO_SEED`, only with `DEMO_CREW=1`), run at boot inside the server, because room membership lives
 * in memory. It keeps 4 public demo rooms open around `point` for 7 more days, each with 4 demo people (preset Open,
 * fixed holdings), and seats them live; the next sweep records their numbers, which feed top tokens. A demo person's
 * address is derived from a label that no key controls, as the demo crew's. With `forAddress` (`DEMO_SEED_FOR`) and
 * that profile signed in once, it also connects it with each of `MET` (see `meet`). Every row belongs to a demo
 * profile or a seeded room, so `wipeDemo` removes it. The rooms and the live seats are one `write`: if a seat fails,
 * the seats made before it leave the live room and the rows roll back. Returns the room IDs.
 */
export async function seedDemo(
  { db, write, live, metrics, now }: Pick<Deps, 'db' | 'write' | 'live' | 'metrics' | 'now'>,
  point: LatLng,
  forAddress: string | null,
): Promise<string[]> {
  const at = iso(now())
  const { rooms, seated } = await write(async (tx) => {
    const rooms = await upsertRooms(tx, point, at, iso(now() + OPEN_MS))
    const seated: ProfileRow[] = []
    try {
      for (const { room, crew } of rooms) seated.push(...(await seatCrew(tx, live, room, crew)))
    } catch (error) {
      for (const row of seated) live.forget(row.id)
      throw error
    }
    return { rooms, seated }
  })
  for (const row of seated) metrics.start(row.address, (wallet) => live.setMetrics(row.id, wallet))

  const [me] = forAddress
    ? await db<ProfileRow[]>`select * from profiles where address = ${forAddress} and not demo`
    : []
  if (forAddress && !me) console.warn('demo seed: DEMO_SEED_FOR has no profile yet. Sign in once, then restart.')
  if (me) await write((tx) => meet(tx, me, rooms, at))
  console.log(`demo seed: ${rooms.length} rooms${me ? `, ${MET.length} handshakes` : ''}`)
  return rooms.map(({ room }) => room.id)
}

const PROFILES = 'select id from profiles where demo'
const ADDRESSES = 'select address from profiles where demo'
/** ponytail: fixed hex IDs, so inlining them is safe. */
const SEEDED = ROOM_IDS.map((id) => `'${id}'`).join(', ')

/**
 * Each table with its rows tied to a demo profile or a seeded room, children first, so a cascade hides no count. A
 * demo crew room is a real host's: it stays, with every row of its real members that names no demo person.
 */
const WIPE: [table: string, where: string][] = [
  [
    'dm_messages',
    `thread_id in (select id from dm_threads where profile_low in (${PROFILES}) or profile_high in (${PROFILES}))`,
  ],
  ['dm_threads', `profile_low in (${PROFILES}) or profile_high in (${PROFILES})`],
  ['quest_credits', `room_id in (${SEEDED}) or profile_id in (${PROFILES}) or other_profile_id in (${PROFILES})`],
  ['handshakes', `room_id in (${SEEDED}) or profile_a in (${PROFILES}) or profile_b in (${PROFILES})`],
  ['waves', `room_id in (${SEEDED}) or from_profile_id in (${PROFILES}) or to_profile_id in (${PROFILES})`],
  ['room_visits', `room_id in (${SEEDED}) or profile_id in (${PROFILES})`],
  ['room_snapshots', `room_id in (${SEEDED})`],
  ['reports', `room_id in (${SEEDED}) or reporter_profile_id in (${PROFILES}) or target_address in (${ADDRESSES})`],
  ['blocks', `blocker_profile_id in (${PROFILES}) or blocked_address in (${ADDRESSES})`],
  ['badges', `profile_id in (${PROFILES})`],
  ['sessions', `profile_id in (${PROFILES})`],
  ['wallet_metrics_cache', `address in (${ADDRESSES})`],
  ['rooms', `id in (${SEEDED})`],
  ['profiles', 'demo'],
]

/**
 * Deletes the seeded rooms, the demo profiles and every row tied to either, in one `write`, and returns the count
 * per table. A real user's other rows stay; its badges stay too, because a badge row names no room.
 */
export function wipeDemo(write: Deps['write']): Promise<Record<string, number>> {
  return write(async (tx) => {
    const counts: Record<string, number> = {}
    for (const [table, where] of WIPE) counts[table] = (await tx.unsafe(`delete from ${table} where ${where}`)).count
    return counts
  })
}
