type Gate = {
  /** The crew was added from this screen; the socket may not have brought the members yet. */
  added: boolean
  /** This phone hosts the room. */
  hosted: boolean
  members: readonly { demo: boolean }[]
  /** `GET /config` says the server has the demo crew on. */
  on: boolean
  /** The room socket: the crew can only join an open room. */
  status: string
}

/**
 * True when the "Add demo crew" row shows: the host, in an open room, on a server with the crew on, while no demo
 * person is in the room and none is on the way.
 */
export function canAddDemoCrew({ added, hosted, members, on, status }: Gate): boolean {
  return hosted && on && status === 'open' && !added && !members.some((m) => m.demo)
}
