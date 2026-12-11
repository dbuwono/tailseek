export type HostedRoom = { closesAt: number; isPublic: boolean; name: string; roomId: string; url: string }

export const pruneHosted = (list: readonly HostedRoom[], now: number): HostedRoom[] =>
  list.filter((r) => r.closesAt > now)

export const upsertHosted = (list: readonly HostedRoom[], room: HostedRoom): HostedRoom[] => [
  ...list.filter((r) => r.roomId !== room.roomId),
  room,
]
