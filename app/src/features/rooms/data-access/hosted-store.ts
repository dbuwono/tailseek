import { createMMKV } from 'react-native-mmkv'

import { APP_STORAGE_ID } from '@/features/cluster/data-access/create-cluster-props'
import { createMmkvCache } from '@/features/cluster/data-access/mmkv-cache'
import { type HostedRoom, pruneHosted, upsertHosted } from '@/features/rooms/util/hosted-rooms'

/** The rooms this phone hosts. Only here, never sent anywhere; expired ones are dropped when read. */
const cache = createMmkvCache<HostedRoom[]>({
  storage: createMMKV({ id: APP_STORAGE_ID }),
  storageKey: 'tailseek:hosted',
})

export function readHosted(): HostedRoom[] {
  const stored: unknown = cache.get()
  return pruneHosted(Array.isArray(stored) ? (stored as HostedRoom[]) : [], Date.now())
}

export const saveHosted = (room: HostedRoom) => cache.set(upsertHosted(readHosted(), room))

export const removeHosted = (roomId: string) => cache.set(readHosted().filter((r) => r.roomId !== roomId))
