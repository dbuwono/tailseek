import type { HandshakeStatus } from '@tailseek/sdk'

import { createJsonCache } from '@/features/core/data-access/storage'
import {
  sameHandshake,
  seedHandshake,
  type StoredHandshakes,
  withHandshake,
} from '@/features/rooms/util/stored-handshakes'

const cache = createJsonCache<StoredHandshakes>('tailseek:handshakes')

type Handshake = { handshakeId: string; signature: string; status: HandshakeStatus | null }

export const readHandshake = (address: string | null | undefined, waveId: string) =>
  seedHandshake(cache.get(), address, waveId)

export const saveHandshake = (address: string, waveId: string, handshake: Handshake | null) => {
  if (sameHandshake(seedHandshake(cache.get(), address, waveId), handshake)) return
  cache.set(withHandshake(cache.get(), address, waveId, handshake))
}

/** Waves whose stored handshake was already asked about for this account in this app run. */
export const refreshed = new Set<string>()

export const clearHandshakes = () => {
  refreshed.clear()
  cache.clear()
}
