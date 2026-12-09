import type { HandshakeStatus } from '@tailseek/sdk'
import { createMMKV } from 'react-native-mmkv'

import { APP_STORAGE_ID } from '@/features/cluster/data-access/create-cluster-props'
import { createMmkvCache } from '@/features/cluster/data-access/mmkv-cache'
import { seedHandshake, type StoredHandshakes, withHandshake } from '@/features/rooms/util/stored-handshakes'

const cache = createMmkvCache<StoredHandshakes>({
  storage: createMMKV({ id: APP_STORAGE_ID }),
  storageKey: 'tailseek:handshakes',
})

type Handshake = { handshakeId: string; signature: string; status: HandshakeStatus | null }

export const readHandshake = (address: string | null | undefined, waveId: string) =>
  seedHandshake(cache.get(), address, waveId)

export const saveHandshake = (address: string, waveId: string, handshake: Handshake | null) =>
  cache.set(withHandshake(cache.get(), address, waveId, handshake))

export const clearHandshakes = () => cache.clear()
