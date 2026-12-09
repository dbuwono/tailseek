import type { Aggregates, JoinResponse, Room } from '@tailseek/sdk'

/** A room with nobody counted yet. */
export const NO_AGGREGATES: Aggregates = {
  fearGreed: null,
  ghostCount: 0,
  memberCount: 0,
  pulsePct: null,
  roomPnlPct: null,
  sharedBag: [],
}

/** The room this phone stored for one account. */
export type StoredJoined = { address: string; room: Room }

/** The stored room, only when it belongs to this address. Anything else, or junk, is nothing. */
export function ownedRoom(stored: unknown, address: string | null | undefined): Room | undefined {
  const s = stored as Partial<StoredJoined> | null | undefined
  return address && s?.address === address && s.room ? s.room : undefined
}

/**
 * A room screen to show before the server answers, from the room this account last joined. Nothing when it is another
 * account or room, or closed. The socket then fills in the members.
 */
export function seedJoined(
  stored: unknown,
  address: string | null | undefined,
  roomId: string,
  now: number,
): JoinResponse | undefined {
  const room = ownedRoom(stored, address)
  if (!room || room.id !== roomId || !(Date.parse(room.closesAt) > now)) return undefined
  return { aggregates: NO_AGGREGATES, members: [], room }
}

/** What to clear: the stored room of this id (or any, with no id), for this account or another one. */
export const shouldClear = (stored: unknown, roomId?: string): boolean => {
  const s = stored as Partial<StoredJoined> | null | undefined
  return !!s && (roomId === undefined || s.room?.id === roomId)
}
