import {
  ROOM_LIMITS,
  type CreateRoomRequest,
  type CreateRoomResponse,
  type JoinError,
  type JoinResponse,
  type Preset,
  type PublicRoomsResponse,
  type Room,
  type SpectateResponse,
  type VisibleMember,
} from '@tailseek/sdk'
import { Hono, type Context } from 'hono'

import type { Deps } from '../app'
import { isPreset, type ProfileRow } from '../auth/profiles'
import { requireSession, type AuthEnv } from '../auth/sessions'
import { fail, iso, readJson } from '../http'
import { checkJoin, type Fix } from './join'

type RoomRow = {
  id: string
  host_profile_id: string
  name: string
  lat: number | null
  lng: number | null
  radius_m: number
  is_public: number
  closes_at: string
  closed_at: string | null
}

const ROOM_TTL_MS = 12 * 3_600_000
const MAX_OPEN_ROOMS = 3
const PUBLIC_LIST_LIMIT = 500

const JOIN_MESSAGES: Record<JoinError, string> = {
  room_closed: 'This room is closed.',
  mocked_location: 'The location comes from a mock provider.',
  coarse_location: 'The location is not accurate enough. Move near a window and try again.',
  outside_radius: 'You are outside the room.',
}

const joinFail = (c: Context, error: JoinError) =>
  fail(c, error === 'room_closed' ? 410 : 403, error, JOIN_MESSAGES[error])

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const isLat = (value: unknown): value is number => isNumber(value) && Math.abs(value) <= 90
const isLng = (value: unknown): value is number => isNumber(value) && Math.abs(value) <= 180

/** Checks a create body at the trust boundary. A bad radius has its own error code, so the app can say why. */
function parseCreate(body: Record<string, unknown> | null): CreateRoomRequest | 'bad_radius' | null {
  const name = typeof body?.name === 'string' ? body.name.trim() : ''
  if (!body || name.length === 0 || name.length > ROOM_LIMITS.maxNameLength) return null
  const { lat, lng, radiusM, isPublic } = body
  if (!isLat(lat) || !isLng(lng) || typeof isPublic !== 'boolean') return null
  if (typeof radiusM !== 'number' || !Number.isInteger(radiusM)) return 'bad_radius'
  if (radiusM < ROOM_LIMITS.minRadiusM || radiusM > ROOM_LIMITS.maxRadiusM) return 'bad_radius'
  return { name, lat, lng, radiusM, isPublic }
}

/** Checks a join body. The fix lives only in the request handler: it is never logged, stored or sent on. */
function parseJoin(
  body: Record<string, unknown> | null,
): { fix: Fix; preset: Preset; meetPoint: string | null } | null {
  if (!body) return null
  const { lat, lng, accuracyM, mocked, preset, meetPoint } = body
  if (!isLat(lat) || !isLng(lng) || !isNumber(accuracyM) || accuracyM < 0 || typeof mocked !== 'boolean') return null
  if (!isPreset(preset)) return null
  if (meetPoint !== undefined && typeof meetPoint !== 'string') return null
  const meet = meetPoint?.trim() ?? ''
  if (meet.length > ROOM_LIMITS.maxMeetPointLength) return null
  return { fix: { lat, lng, accuracyM, mocked }, preset, meetPoint: meet || null }
}

/** The contract view of an open room, or null when the room is closed and its center is gone. */
function toRoom(row: RoomRow): Room | null {
  if (row.lat === null || row.lng === null || row.closed_at !== null) return null
  return {
    id: row.id,
    name: row.name,
    lat: row.lat,
    lng: row.lng,
    radiusM: row.radius_m,
    isPublic: row.is_public === 1,
    closesAt: row.closes_at,
  }
}

/**
 * Room routes (spec sections 5.2, 5.6, C9). The public list and spectate need no session; a private room ID is never
 * listed, so its QR is the only way in. Only a host with a Genesis Token creates a public room, so throwaway wallets
 * cannot flood the map. The list and spectate check the token again when they read, so a host who loses it drops off.
 */
export function roomRoutes({ db, env, now, live, metrics }: Deps) {
  const app = new Hono<AuthEnv>()
  const session = requireSession(db, now)
  const readRoom = (id: string) => db.query('select * from rooms where id = ?').get(id) as RoomRow | null
  const listed =
    'r.is_public = 1 and exists (select 1 from profiles p where p.id = r.host_profile_id and p.sgt_mint is not null)'

  app.post('/rooms', session, async (c) => {
    const room = parseCreate(await readJson(c))
    if (room === 'bad_radius') return fail(c, 400, 'bad_radius', 'radiusM must be a whole number from 50 to 500.')
    if (!room) return fail(c, 400, 'bad_request', 'Send name (1 to 60 characters), lat, lng, radiusM and isPublic.')
    if (room.isPublic && c.var.profile.sgt_mint === null)
      return fail(c, 403, 'not_verified', 'A public room needs a Seeker Genesis Token. Create a private room.')
    const hostId = c.var.profile.id
    const { open } = db
      .query('select count(*) as open from rooms where host_profile_id = ? and closed_at is null and closes_at > ?')
      .get(hostId, iso(now())) as { open: number }
    if (open >= MAX_OPEN_ROOMS) return fail(c, 403, 'forbidden', 'Close one of your 3 open rooms first.')
    const id = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('hex')
    db.run(
      'insert into rooms (id, host_profile_id, name, lat, lng, radius_m, is_public, created_at, closes_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        id,
        hostId,
        room.name,
        room.lat,
        room.lng,
        room.radiusM,
        room.isPublic ? 1 : 0,
        iso(now()),
        iso(now() + ROOM_TTL_MS),
      ],
    )
    const url = `${env.publicBaseUrl.replace(/\/$/, '')}/r/${id}`
    return c.json({ roomId: id, url } satisfies CreateRoomResponse)
  })

  app.get('/rooms/public', (c) => {
    const rows = db
      .query(
        `select r.* from rooms r where ${listed} and r.closed_at is null and r.closes_at > ? order by r.created_at desc limit ?`,
      )
      .all(iso(now()), PUBLIC_LIST_LIMIT) as RoomRow[]
    const rooms = rows.flatMap((row) => {
      const room = toRoom(row)
      return room
        ? [
            {
              id: room.id,
              name: room.name,
              lat: room.lat,
              lng: room.lng,
              radiusM: room.radiusM,
              memberCount: live.count(room.id),
            },
          ]
        : []
    })
    return c.json({ rooms } satisfies PublicRoomsResponse)
  })

  app.get('/rooms/:id/public', (c) => {
    const row = db
      .query(`select r.* from rooms r where r.id = ? and ${listed}`)
      .get(c.req.param('id')) as RoomRow | null
    const room = row && row.closes_at > iso(now()) ? toRoom(row) : null
    if (!room) return fail(c, 404, 'not_found', 'No open public room with this ID.')
    return c.json({ room, aggregates: live.aggregates(room.id) } satisfies SpectateResponse)
  })

  app.post('/rooms/:id/join', session, async (c) => {
    const body = parseJoin(await readJson(c))
    if (!body) return fail(c, 400, 'bad_request', 'Send lat, lng, accuracyM, mocked, preset and an optional meetPoint.')
    const row = readRoom(c.req.param('id'))
    if (!row) return fail(c, 404, 'not_found', 'No room with this ID.')
    const room = toRoom(row)
    if (!room) return joinFail(c, 'room_closed')
    const center = { lat: room.lat, lng: room.lng }
    const error = checkJoin(body.fix, { center, radiusM: room.radiusM, closesAt: room.closesAt }, now())
    if (error) return joinFail(c, error)
    const profile = db
      .query('update profiles set preset = ? where id = ? returning *')
      .get(body.preset, c.var.profile.id) as ProfileRow
    const view = live.join(room.id, { center, radiusM: room.radiusM }, profile, body.meetPoint)
    metrics.start(profile.address, (wallet) => live.setMetrics(profile.id, wallet))
    return c.json({ room, ...view } satisfies JoinResponse)
  })

  app.post('/rooms/:id/leave', session, (c) => {
    live.leave(c.req.param('id'), c.var.profile.id)
    return c.body(null, 204)
  })

  app.post('/rooms/:id/close', session, (c) => {
    const row = readRoom(c.req.param('id'))
    if (!row) return fail(c, 404, 'not_found', 'No room with this ID.')
    if (row.host_profile_id !== c.var.profile.id) return fail(c, 403, 'forbidden', 'Only the host closes the room.')
    live.close(row.id)
    return c.body(null, 204)
  })

  app.get('/rooms/:id/members/:address', session, (c) => {
    const { inRoom, member } = live.view(c.req.param('id'), c.var.profile.id, c.req.param('address'))
    if (!inRoom) return fail(c, 403, 'forbidden', 'Join the room first.')
    if (!member) return fail(c, 404, 'not_found', 'No visible member with this address.')
    return c.json(member satisfies VisibleMember)
  })

  return app
}
