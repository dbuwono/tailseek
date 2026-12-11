/** A Solana address as base58 text; anything else in a notification is not routed, so a push cannot steer the app. */
const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

const ROOM_ID = /^[0-9a-f]{32}$/
const SOCIAL = new Set(['wave', 'wave_accepted', 'handshake'])

/** The peer of a `dm` push, or null for any other data. */
export function pushPeer(data: unknown): string | null {
  const { t, peer } = (data ?? {}) as { t?: unknown; peer?: unknown }
  return t === 'dm' && typeof peer === 'string' && ADDRESS.test(peer) ? peer : null
}

/** The thread a tap opens. Every tab has the route; Me holds the inbox the thread came from. */
export const pushRoute = (peer: string) => `/me/dm/${peer}` as const

/** The peer of the open chat thread (`…/dm/<address>`), or null on any other screen. */
export const openThreadPeer = (pathname: string) => /\/dm\/([^/]+)$/.exec(pathname)?.[1] ?? null

/** A push for the thread already on screen stays quiet: the live thread shows the message. */
export const showsBanner = (data: unknown, openPeer: string | null) => {
  const peer = pushPeer(data)
  return peer === null || peer !== openPeer
}

/** The screen a tapped push opens, or null for any data that is not a valid push. Every tab has these routes. */
export function pushPath(data: unknown): string | null {
  const peer = pushPeer(data)
  if (peer) return pushRoute(peer)
  const { t, roomId, address } = (data ?? {}) as Record<string, unknown>
  if (typeof t !== 'string' || !SOCIAL.has(t) || typeof address !== 'string' || !ADDRESS.test(address)) return null
  if (t === 'handshake') return `/me/profile/${address}`
  return typeof roomId === 'string' && ROOM_ID.test(roomId) ? `/me/room/${roomId}?card=${address}` : null
}
