import type { LatLng, NarrativeSlice, Preset, RemovedReason, TokenMetrics, Toggles } from '@tailseek/sdk'

/** The numbers the metrics engine gives for one member. Only aggregates read `valueUsd` and `unrealizedPnlUsd`. */
export type MemberMetrics = {
  holdings: TokenMetrics[]
  narrativeDna: NarrativeSlice[]
  valueUsd: number
  unrealizedPnlUsd: number
}

/**
 * One person in one room, in memory only. `meetPoint` lives here and never in the database. `blocks` holds the
 * addresses this member blocked. `pinAt` is the time of the last relayed pin, or null when the member never sent one.
 */
export type Member = {
  profileId: string
  address: string
  verified: boolean
  skrName: string | null
  preset: Preset
  toggles: Toggles
  hiddenTokens: string[]
  meetPoint: string | null
  blocks: Set<string>
  metrics: MemberMetrics | null
  lastSeen: number
  pinAt: number | null
}

export type Removal = { roomId: string; profileId: string; reason: RemovedReason }
export type Registry = ReturnType<typeof createRegistry>

const SILENCE_MS = 5 * 60_000

/**
 * Who is in which room. One profile is in one room at most. A room entry exists only while it has members, so the
 * maps never hold an empty room. After a restart the registry is empty: the first heartbeat of each member gets
 * `timeout`, and the app joins again.
 */
export function createRegistry() {
  const rooms = new Map<string, { center: LatLng; radiusM: number; members: Map<string, Member> }>()
  const roomOf = new Map<string, string>()

  function remove(roomId: string, profileId: string): boolean {
    const room = rooms.get(roomId)
    if (!room?.members.delete(profileId)) return false
    roomOf.delete(profileId)
    if (room.members.size === 0) rooms.delete(roomId)
    return true
  }

  return {
    /** Adds or replaces the member. Returns the room the member left, when it moved from another room. */
    join(roomId: string, center: LatLng, radiusM: number, member: Member): string | undefined {
      const previous = roomOf.get(member.profileId)
      if (previous !== undefined && previous !== roomId) remove(previous, member.profileId)
      const room = rooms.get(roomId) ?? { center, radiusM, members: new Map() }
      rooms.set(roomId, room)
      room.members.set(member.profileId, member)
      roomOf.set(member.profileId, roomId)
      return previous === roomId ? undefined : previous
    },
    leave: remove,
    /** A heartbeat from a non-member gets `timeout`, so an app that missed its removal joins again. */
    heartbeat(roomId: string, profileId: string, inside: boolean, now: number): Removal | null {
      const member = rooms.get(roomId)?.members.get(profileId)
      if (!member) return { roomId, profileId, reason: 'timeout' }
      if (!inside) {
        remove(roomId, profileId)
        return { roomId, profileId, reason: 'outside' }
      }
      member.lastSeen = now
      return null
    },
    /** Removes every member silent for more than 5 minutes. */
    sweep(now: number): Removal[] {
      const removed: Removal[] = []
      for (const [roomId, room] of rooms)
        for (const member of room.members.values())
          if (now - member.lastSeen > SILENCE_MS)
            removed.push({ roomId, profileId: member.profileId, reason: 'timeout' })
      for (const removal of removed) remove(removal.roomId, removal.profileId)
      return removed
    },
    /** Removes and returns every member of the room. */
    close(roomId: string): Member[] {
      const members = [...(rooms.get(roomId)?.members.values() ?? [])]
      for (const member of members) remove(roomId, member.profileId)
      return members
    },
    members: (roomId: string): Member[] => [...(rooms.get(roomId)?.members.values() ?? [])],
    member: (roomId: string, profileId: string) => rooms.get(roomId)?.members.get(profileId),
    place(roomId: string): { center: LatLng; radiusM: number } | undefined {
      const room = rooms.get(roomId)
      return room && { center: room.center, radiusM: room.radiusM }
    },
    roomOf: (profileId: string) => roomOf.get(profileId),
    count: (roomId: string) => rooms.get(roomId)?.members.size ?? 0,
  }
}
