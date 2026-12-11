import type { Aggregates, JoinResponse, Room } from '@tailseek/sdk'

export const NO_AGGREGATES: Aggregates = {
  fearGreed: null,
  ghostCount: 0,
  memberCount: 0,
  pulsePct: null,
  roomPnlPct: null,
  sharedBag: [],
}

export type StoredJoined = { address: string; room: Room }

/** Check the owner so consecutive accounts on this device cannot see each other's stored room. */
export function ownedRoom(stored: unknown, address: string | null | undefined): Room | undefined {
  const s = stored as Partial<StoredJoined> | null | undefined
  return address && s?.address === address && s.room ? s.room : undefined
}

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

export const shouldClear = (stored: unknown, roomId?: string): boolean => {
  const s = stored as Partial<StoredJoined> | null | undefined
  return !!s && (roomId === undefined || s.room?.id === roomId)
}
