/** A room this phone created. `closesAt` is epoch ms. */
export type HostedRoom = { closesAt: number; isPublic: boolean; name: string; roomId: string; url: string }

/** The rooms that have not closed yet. */
export const pruneHosted = (list: readonly HostedRoom[], now: number): HostedRoom[] =>
  list.filter((r) => r.closesAt > now)

/** Adds the room, or replaces the one with the same id. */
export const upsertHosted = (list: readonly HostedRoom[], room: HostedRoom): HostedRoom[] => [
  ...list.filter((r) => r.roomId !== room.roomId),
  room,
]
