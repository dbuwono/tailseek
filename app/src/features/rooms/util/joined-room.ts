import type { JoinResponse, Room } from '@tailseek/sdk'

const EMPTY = { fearGreed: null, ghostCount: 0, memberCount: 0, pulsePct: null, roomPnlPct: null, sharedBag: [] }

/**
 * A room screen to show before the server answers, from the room this phone last joined. Nothing when it is another
 * room, malformed or closed. The socket then fills in the members, or the server's timeout removes you.
 */
export function seedJoined(stored: unknown, roomId: string, now: number): JoinResponse | undefined {
  const room = stored as Room | null | undefined
  if (!room || room.id !== roomId || !(Date.parse(room.closesAt) > now)) return undefined
  return { aggregates: EMPTY, members: [], room }
}
