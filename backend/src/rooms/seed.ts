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

/** `at` pins a room in another city so city search has something to find; the rest sit around DEMO_SEED. */
type Spec = {
  name: string
  description: string
  dxM: number
  dyM: number
  radiusM: number
  crew: string[]
  at?: LatLng
}

const LONDON = { lat: 51.5155, lng: -0.0922 }
const LISBON = { lat: 38.7139, lng: -9.1394 }
const SINGAPORE = { lat: 1.2834, lng: 103.8607 }

const ROOMS: Spec[] = [
  {
    name: 'DEMO · Solana Builders Breakfast',
    description: 'Coffee, pastries and quick demos before the day starts. Bring what you shipped this week.',
    dxM: 0,
    dyM: 0,
    radiusM: 300,
    crew: ['kai', 'leo', 'ravi', 'mira'],
  },
  {
    name: 'DEMO · Seeker Owners Meetup',
    description: 'Seeker owners swap dApp Store finds, Genesis Token perks and setup tips. New owners welcome.',
    dxM: 900,
    dyM: 600,
    radiusM: 150,
    crew: ['zoe', 'hana', 'sam', 'ravi'],
  },
  {
    name: 'DEMO · DeFi Night Market',
    description: 'Street food and LP talk. Compare yields, trade war stories, find a co-founder.',
    dxM: -700,
    dyM: 1100,
    radiusM: 150,
    crew: ['nara', 'tara', 'kai', 'omar'],
  },
  {
    name: 'DEMO · Hacker House Mixer',
    description: 'Open house for builders in town for the hackathon. Pitch your idea, find a team, stay for the jam.',
    dxM: 400,
    dyM: -1300,
    radiusM: 150,
    crew: ['leo', 'omar', 'nara', 'mira'],
  },
  {
    name: 'DEMO · After-Work Mixer',
    description: 'Drinks after work in the City. Traders, builders and the odd VC, comparing what they hold.',
    dxM: 0,
    dyM: 0,
    radiusM: 200,
    crew: ['hana', 'kai', 'tara', 'sam'],
    at: LONDON,
  },
  {
    name: 'DEMO · Shoreditch Builders Night',
    description: 'Laptops out in Shoreditch. Ship something small, show it at nine.',
    dxM: 700,
    dyM: 1300,
    radiusM: 150,
    crew: ['ravi', 'zoe', 'hana', 'mira'],
    at: LONDON,
  },
  {
    name: 'DEMO · Lisbon Nomad Builders',
    description: 'Remote builders in Lisbon. Coworking by day, token talk at sunset.',
    dxM: 0,
    dyM: 0,
    radiusM: 250,
    crew: ['mira', 'leo', 'nara', 'hana'],
    at: LISBON,
  },
  {
    name: 'DEMO · Rooftop Sunset Meetup',
    description: 'Rooftop chairs, Seekers and a sunset. Bring your best trade of the year.',
    dxM: -1500,
    dyM: 300,
    radiusM: 200,
    crew: ['sam', 'tara', 'kai', 'nara'],
    at: LISBON,
  },
  {
    name: 'DEMO · Marina Bay Builders Brunch',
    description: 'Brunch by the bay for founders in town. Short demos, long coffee.',
    dxM: 0,
    dyM: 0,
    radiusM: 200,
    crew: ['nara', 'ravi', 'mira', 'zoe'],
    at: SINGAPORE,
  },
  {
    name: 'DEMO · Tanjong Pagar Supper Club',
    description: 'Late supper after the conference. Who held through the dip, and who sold?',
    dxM: -1600,
    dyM: -800,
    radiusM: 150,
    crew: ['omar', 'hana', 'leo', 'kai'],
    at: SINGAPORE,
  },
]

/** Renamed demo people keep the label their address came from, so a restart renames the same records in place. */
const FIRST_LABEL: Record<string, string> = {
  leo: 'dewa',
  sam: 'budi',
  omar: 'gilang',
  zoe: 'sari',
  hana: 'ayu',
  ravi: 'raka',
}

/** Leave the first room unconnected so a live demo can still show a first wave there. */
const MET: [room: number, name: string][] = [
  [1, 'zoe'],
  [1, 'hana'],
  [2, 'tara'],
  [3, 'omar'],
]

/** Derive demo IDs from fixed labels so a restart can find the same records. */
const fixed = (label: string) => createHash('sha256').update(`tailseek-demo-seed|${label}`).digest()
const fixedId = (label: string) => fixed(label).toString('hex', 0, 16)
const ROOM_IDS = ROOMS.map((_, i) => fixedId(`room:${i}`))

const offset = (p: LatLng, dxM: number, dyM: number): LatLng => ({
  lat: p.lat + dyM / METERS_PER_DEGREE,
  lng: p.lng + dxM / (METERS_PER_DEGREE * Math.cos((p.lat * Math.PI) / 180)),
})

type Seeded = { room: { id: string; lat: number; lng: number; radius_m: number }; crew: ProfileRow[] }

/** Upsert demo rooms so a restart does not produce duplicate events. */
async function upsertRooms(tx: Tx, point: LatLng, at: string, closesAt: string): Promise<Seeded[]> {
  const rooms: Seeded[] = []
  for (const [i, spec] of ROOMS.entries()) {
    const crew: ProfileRow[] = []
    for (const name of spec.crew) {
      const [row] = await tx<ProfileRow[]>`
        insert into profiles (id, address, skr_name, preset, demo, created_at)
        values (${crypto.randomUUID()}, ${getAddressDecoder().decode(fixed(`person:${i}:${FIRST_LABEL[name] ?? name}`))}, ${`${name}.demo`},
                'open', true, ${at})
        on conflict (address) do update set skr_name = excluded.skr_name returning *`
      crew.push(row!)
    }
    const { lat, lng } = offset(spec.at ?? point, spec.dxM, spec.dyM)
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

/** Seed inside the server because live membership only exists in its memory. */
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
/** Inlined into SQL: safe because the IDs are fixed hex. */
const SEEDED = ROOM_IDS.map((id) => `'${id}'`).join(', ')

/** Delete children first so cascading deletes cannot hide rows from the reported totals. */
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

/** Limit cleanup to demo-linked rows so real users' unrelated activity survives. */
export function wipeDemo(write: Deps['write']): Promise<Record<string, number>> {
  return write(async (tx) => {
    const counts: Record<string, number> = {}
    for (const [table, where] of WIPE) counts[table] = (await tx.unsafe(`delete from ${table} where ${where}`)).count
    return counts
  })
}
