import type { Database } from 'bun:sqlite'
import { isInside, type Aggregates, type LatLng, type VisibleMember } from '@tailseek/sdk'

import { toProfile, type ProfileRow } from '../auth/profiles'
import { iso } from '../http'
import type { Hub } from '../ws/hub'
import { offsetM } from './join'
import { createRegistry, type Member, type Removal } from './registry'
import { computeAggregates, visibleMember } from './view'

export type Live = ReturnType<typeof createLive>
type Place = { center: LatLng; radiusM: number }

const PIN_INTERVAL_MS = 5_000

/**
 * The live side of rooms: the registry, the room updates over the hub, the pin relay and the room close. Every
 * change sends each member its own `room` message, because what a member sees depends on the viewer. Ceiling: that is
 * n² visibility checks per change, about 10,000 for a room of 100; send diffs when rooms grow past that.
 */
export function createLive({ db, hub, now }: { db: Database; hub: Hub; now: () => number }) {
  const registry = createRegistry()

  const visibleTo = (viewer: Member, members: Member[]): VisibleMember[] =>
    members.flatMap((target) => visibleMember(viewer, target) ?? [])

  function publish(roomId: string) {
    const members = registry.members(roomId)
    const aggregates = computeAggregates(members)
    for (const viewer of members)
      hub.send(viewer.profileId, { t: 'room', aggregates, members: visibleTo(viewer, members) })
  }

  const notify = ({ roomId, profileId, reason }: Removal) => hub.send(profileId, { t: 'removed', roomId, reason })

  function toMember(row: ProfileRow, meetPoint: string | null): Member {
    const profile = toProfile(row)
    const blocked = db.query('select blocked_address from blocks where blocker_profile_id = ?').all(row.id) as {
      blocked_address: string
    }[]
    return {
      profileId: row.id,
      address: row.address,
      verified: profile.verified,
      skrName: profile.skrName,
      preset: profile.preset,
      toggles: profile.toggles,
      hiddenTokens: profile.hiddenTokens,
      meetPoint,
      blocks: new Set(blocked.map((block) => block.blocked_address)),
      metrics: null,
      lastSeen: now(),
      pinAt: null,
    }
  }

  /**
   * Relays a pin only from an Open member with the pin switch on, from inside the radius, at most every 5 seconds, and
   * only to the members whose view of the sender has `pinOn`. The position is never stored: only the offset leaves.
   */
  function relayPin(profileId: string, roomId: string, position: LatLng) {
    const sender = registry.member(roomId, profileId)
    const place = registry.place(roomId)
    if (!sender || !place || sender.preset !== 'open' || !sender.toggles.pin) return
    const at = now()
    if (sender.pinAt !== null && at - sender.pinAt < PIN_INTERVAL_MS) return
    if (!isInside(position, place.center, place.radiusM, 0)) return
    const first = sender.pinAt === null
    sender.pinAt = at
    const { dxM, dyM } = offsetM(place.center, position)
    for (const viewer of registry.members(roomId))
      if (visibleMember(viewer, sender)?.pinOn)
        hub.send(viewer.profileId, { t: 'pin', address: sender.address, dxM, dyM })
    if (first) publish(roomId)
  }

  function closeMembers(roomId: string) {
    for (const member of registry.close(roomId)) notify({ roomId, profileId: member.profileId, reason: 'closed' })
  }

  hub.listen((profileId, message) => {
    if (message.t === 'pos') return relayPin(profileId, message.roomId, message)
    const removal = registry.heartbeat(message.roomId, profileId, message.inside, now())
    if (!removal) return
    notify(removal)
    if (removal.reason === 'outside') publish(removal.roomId)
  })

  return {
    /** Adds the member and sends the update to the room, and to the room it left. Returns what the joiner sees. */
    join(roomId: string, place: Place, row: ProfileRow, meetPoint: string | null) {
      const member = toMember(row, meetPoint)
      const left = registry.join(roomId, place.center, place.radiusM, member)
      if (left !== undefined) publish(left)
      publish(roomId)
      const members = registry.members(roomId)
      return { aggregates: computeAggregates(members), members: visibleTo(member, members) }
    },
    leave(roomId: string, profileId: string) {
      if (registry.leave(roomId, profileId)) publish(roomId)
    },
    /** Applies a privacy change to the room the profile is in, so the others see it at once. */
    updateProfile(row: ProfileRow) {
      const roomId = registry.roomOf(row.id)
      const member = roomId === undefined ? undefined : registry.member(roomId, row.id)
      if (!roomId || !member) return
      const { preset, toggles, hiddenTokens, skrName, verified } = toProfile(row)
      Object.assign(member, { preset, toggles, hiddenTokens, skrName, verified })
      publish(roomId)
    },
    aggregates: (roomId: string): Aggregates => computeAggregates(registry.members(roomId)),
    count: registry.count,
    /** `inRoom` is false when the viewer is not a member; `member` is null when the viewer may not see the target. */
    view(roomId: string, viewerId: string, address: string) {
      const viewer = registry.member(roomId, viewerId)
      const target = registry.members(roomId).find((member) => member.address === address)
      return { inRoom: viewer !== undefined, member: viewer && target ? visibleMember(viewer, target) : null }
    },
    /** Closes one room: the center is deleted and every member gets `removed` with reason `closed`. Idempotent. */
    close(roomId: string) {
      db.run('update rooms set lat = null, lng = null, closed_at = ? where id = ? and closed_at is null', [
        iso(now()),
        roomId,
      ])
      closeMembers(roomId)
    },
    /** Runs every 30 s: closes the rooms past `closesAt`, then removes the members silent for 5 minutes. */
    sweep() {
      const at = iso(now())
      const due = db
        .query(
          'update rooms set lat = null, lng = null, closed_at = ? where closed_at is null and closes_at <= ? returning id',
        )
        .all(at, at) as { id: string }[]
      for (const { id } of due) closeMembers(id)
      const removals = registry.sweep(now())
      for (const removal of removals) notify(removal)
      for (const roomId of new Set(removals.map((removal) => removal.roomId))) publish(roomId)
    },
  }
}
