import type { PushData } from '@tailseek/sdk'

/** A Solana address as base58 text; anything else in a notification is not routed, so a push cannot steer the app. */
const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

/** The peer of a `dm` push, or null for any other data. */
export function pushPeer(data: unknown): PushData['peer'] | null {
  const { t, peer } = (data ?? {}) as Partial<PushData>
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
