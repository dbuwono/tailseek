import {
  ROOM_LIMITS,
  type CreateRoomRequest,
  type CreateRoomResponse,
  type JoinError,
  type JoinResponse,
  type Preset,
  type PublicRoom,
  type PublicRoomsMapResponse,
  type PublicRoomsResponse,
  type Room,
  type SpectateResponse,
  type VisibleMember,
} from '@tailseek/sdk'
import { Hono, type Context } from 'hono'

import type { Deps } from '../app'
import { isPreset, type ProfileRow } from '../auth/profiles'
import { requireSession, type AuthEnv } from '../auth/sessions'
import { fail, gone, iso, readJson } from '../http'
import { safeText } from '../text'
import { checkJoin, type Fix } from './join'

type RoomRow = {
  id: string
  host_profile_id: string
  name: string
  description: string | null
  lat: number | null
  lng: number | null
  radius_m: number
  is_public: number
  created_at: string
  closes_at: string
  closed_at: string | null
  demo: number
}

const ROOM_TTL_MS = 12 * 3_600_000
const MAX_OPEN_ROOMS = 3
const MAP_LIMIT = 200
const FEED_DEFAULT = 20
const FEED_MAX = 50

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

/** `minLng,minLat,maxLng,maxLat`, or null when it is not 4 finite numbers in range with min < max. */
function parseBbox(raw: string): [number, number, number, number] | null {
  const parts = raw.split(',')
  if (parts.length !== 4 || parts.some((part) => part.trim() === '')) return null
  const [minLng, minLat, maxLng, maxLat] = parts.map(Number)
  // ponytail: a box across the antimeridian (minLng > maxLng) is rejected; split it into two queries to support it.
  if (!isLng(minLng) || !isLng(maxLng) || !isLat(minLat) || !isLat(maxLat)) return null
  if (minLng >= maxLng || minLat >= maxLat) return null
  return [minLng, minLat, maxLng, maxLat]
}

const encodeCursor = (row: { created_at: string; id: string }) =>
  Buffer.from(`${row.created_at}|${row.id}`).toString('base64url')

/** The keyset position inside a cursor, or null when the cursor is not one this server made. */
function decodeCursor(raw: string): { createdAt: string; id: string } | null {
  const [createdAt, id, ...rest] = Buffer.from(raw, 'base64url').toString().split('|')
  if (rest.length > 0 || !id || !/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(createdAt)) return null
  if (encodeCursor({ created_at: createdAt, id }) !== raw) return null
  return { createdAt, id }
}

/** The description of a create body: null when missing or blank, undefined when it breaks the `safeText` rule. */
function descriptionOf(value: unknown): string | null | undefined {
  if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) return null
  return safeText(value, ROOM_LIMITS.maxDescriptionLength) ?? undefined
}

/** Checks a create body at the trust boundary. A bad radius has its own error code, so the app can say why. */
function parseCreate(
  body: Record<string, unknown> | null,
): (Omit<CreateRoomRequest, 'description'> & { description: string | null }) | 'bad_radius' | 'bad_description' | null {
  const name = typeof body?.name === 'string' ? body.name.trim() : ''
  if (!body || name.length === 0 || name.length > ROOM_LIMITS.maxNameLength) return null
  const description = descriptionOf(body.description)
  if (description === undefined) return 'bad_description'
  const { lat, lng, radiusM, isPublic } = body
  if (!isLat(lat) || !isLng(lng) || typeof isPublic !== 'boolean') return null
  if (typeof radiusM !== 'number' || !Number.isInteger(radiusM)) return 'bad_radius'
  if (radiusM < ROOM_LIMITS.minRadiusM || radiusM > ROOM_LIMITS.maxRadiusM) return 'bad_radius'
  return { name, description, lat, lng, radiusM, isPublic }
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
    description: row.description,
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
 * A demo room is listed (flagged `demo`) and spectated only with `DEMO_CREW=1`, and its host needs no token.
 */
export function roomRoutes({ db, env, now, live, metrics }: Deps) {
  const app = new Hono<AuthEnv>()
  const session = requireSession(db, now)
  const readRoom = (id: string) => db.query('select * from rooms where id = ?').get(id) as RoomRow | null
  const real =
    'r.demo = 0 and exists (select 1 from profiles p where p.id = r.host_profile_id and p.sgt_mint is not null)'
  const listed = () => `r.is_public = 1 and (${real}${env.demoCrew ? ' or r.demo = 1' : ''})`

  app.post('/rooms', session, async (c) => {
    const room = parseCreate(await readJson(c))
    if (room === 'bad_radius') return fail(c, 400, 'bad_radius', 'radiusM must be a whole number from 50 to 500.')
    if (room === 'bad_description')
      return fail(
        c,
        400,
        'bad_description',
        `About must be plain text, up to ${ROOM_LIMITS.maxDescriptionLength} characters.`,
      )
    if (!room)
      return fail(
        c,
        400,
        'bad_request',
        `Send name (1 to ${ROOM_LIMITS.maxNameLength} characters), lat, lng, radiusM, isPublic and an optional description (up to ${ROOM_LIMITS.maxDescriptionLength} characters of plain text).`,
      )
    if (room.isPublic && c.var.profile.sgt_mint === null)
      return fail(c, 403, 'not_verified', 'A public room needs a Seeker Genesis Token. Create a private room.')
    const hostId = c.var.profile.id
    const { open } = db
      .query('select count(*) as open from rooms where host_profile_id = ? and closed_at is null and closes_at > ?')
      .get(hostId, iso(now())) as { open: number }
    if (open >= MAX_OPEN_ROOMS) return fail(c, 403, 'forbidden', 'Close one of your 3 open rooms first.')
    const id = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('hex')
    const { changes } = db.run(
      `insert into rooms (id, host_profile_id, name, description, lat, lng, radius_m, is_public, created_at, closes_at)
       select ?, ?, ?, ?, ?, ?, ?, ?, ?, ? where exists (select 1 from profiles where id = ?)`,
      [
        id,
        hostId,
        room.name,
        room.description,
        room.lat,
        room.lng,
        room.radiusM,
        room.isPublic ? 1 : 0,
        iso(now()),
        iso(now() + ROOM_TTL_MS),
        hostId,
      ],
    )
    if (changes === 0) return gone(c)
    const url = `${env.publicBaseUrl.replace(/\/$/, '')}/r/${id}`
    return c.json({ roomId: id, url } satisfies CreateRoomResponse)
  })

  const toPublic = (row: RoomRow): PublicRoom[] => {
    const room = toRoom(row)
    return room
      ? [
          {
            id: room.id,
            name: room.name,
            description: room.description,
            lat: room.lat,
            lng: room.lng,
            radiusM: room.radiusM,
            memberCount: live.count(room.id),
            ...(row.demo === 1 && { demo: true }),
          },
        ]
      : []
  }

  /**
   * Two modes, both unauthenticated. `?bbox=` is the map: the listed rooms whose center is in the box (the viewport the
   * user panned to, never the user's position). Otherwise it is the feed: `?limit=&cursor=`, newest first, keyset.
   */
  app.get('/rooms/public', (c) => {
    const open = `${listed()} and r.closed_at is null and r.closes_at > ?`
    const bbox = c.req.query('bbox')
    if (bbox !== undefined) {
      const box = parseBbox(bbox)
      if (!box)
        return fail(c, 400, 'bad_request', 'bbox is minLng,minLat,maxLng,maxLat: numbers in range with min below max.')
      const [minLng, minLat, maxLng, maxLat] = box
      const rows = db
        .query(
          `select r.* from rooms r where ${open} and r.lng between ? and ? and r.lat between ? and ? order by r.created_at desc, r.id desc limit ?`,
        )
        .all(iso(now()), minLng, maxLng, minLat, maxLat, MAP_LIMIT + 1) as RoomRow[]
      return c.json({
        rooms: rows.slice(0, MAP_LIMIT).flatMap(toPublic),
        truncated: rows.length > MAP_LIMIT,
      } satisfies PublicRoomsMapResponse)
    }
    const rawLimit = c.req.query('limit')
    const asked = Math.trunc(Number(rawLimit || FEED_DEFAULT))
    const limit = Math.min(FEED_MAX, Math.max(1, Number.isNaN(asked) ? FEED_DEFAULT : asked))
    const rawCursor = c.req.query('cursor')
    const cursor = rawCursor === undefined ? null : decodeCursor(rawCursor)
    if (rawCursor !== undefined && !cursor) return fail(c, 400, 'bad_request', 'cursor is not valid.')
    const after = cursor ? 'and r.created_at <= ? and (r.created_at < ? or (r.created_at = ? and r.id < ?))' : ''
    const args = cursor ? [cursor.createdAt, cursor.createdAt, cursor.createdAt, cursor.id] : []
    const rows = db
      .query(`select r.* from rooms r where ${open} ${after} order by r.created_at desc, r.id desc limit ?`)
      .all(iso(now()), ...args, limit + 1) as RoomRow[]
    const page = rows.slice(0, limit)
    return c.json({
      rooms: page.flatMap(toPublic),
      nextCursor: rows.length > limit ? encodeCursor(page[page.length - 1]) : null,
    } satisfies PublicRoomsResponse)
  })

  /**
   * An open public room gives its live numbers. A room that is closed, or past its end time before the sweep closes
   * it, gives the record that `live` kept, if it has one.
   */
  app.get('/rooms/:id/public', (c) => {
    const row = db
      .query(`select r.* from rooms r where r.id = ? and ${listed()}`)
      .get(c.req.param('id')) as RoomRow | null
    const room = row && row.closes_at > iso(now()) ? toRoom(row) : null
    if (room) return c.json({ room, aggregates: live.aggregates(room.id), recordedAt: null } satisfies SpectateResponse)
    const past = row && live.past(row.id)
    if (!row || !past) return fail(c, 404, 'not_found', 'No public room with this ID.')
    return c.json({
      room: {
        id: row.id,
        name: row.name,
        description: row.description,
        radiusM: row.radius_m,
        closedAt: row.closed_at ?? row.closes_at,
      },
      ...past,
    } satisfies SpectateResponse)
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
      .get(body.preset, c.var.profile.id) as ProfileRow | null
    if (!profile) return gone(c)
    db.run(
      `insert into room_visits (profile_id, room_id, first_joined_at, last_preset) values (?, ?, ?, ?)
       on conflict (profile_id, room_id) do update set last_preset = excluded.last_preset`,
      [profile.id, room.id, iso(now()), body.preset],
    )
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
