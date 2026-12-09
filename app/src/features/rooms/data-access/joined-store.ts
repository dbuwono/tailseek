import type { Room } from '@tailseek/sdk'
import { createMMKV } from 'react-native-mmkv'

import { APP_STORAGE_ID } from '@/features/cluster/data-access/create-cluster-props'
import { createMmkvCache } from '@/features/cluster/data-access/mmkv-cache'
import { type StoredJoined, shouldClear } from '@/features/rooms/util/joined-room'

/** The room this account is in, kept so a restart still knows it. The room only: no members, no position. */
const cache = createMmkvCache<StoredJoined>({
  storage: createMMKV({ id: APP_STORAGE_ID }),
  storageKey: 'tailseek:joined',
})

/** Rooms joined in this app run. A room not in here was restored from storage, and must never join by itself. */
const joinedNow = new Set<string>()

export const readJoined = (): unknown => cache.get()

export const saveJoined = (address: string, room: Room) => {
  joinedNow.add(room.id)
  cache.set({ address, room })
}

export const isRestored = (roomId: string) => !joinedNow.has(roomId)

/** Forgets the stored room of this id, or any room with no id (sign-out). */
export const clearJoined = (roomId?: string) => {
  if (roomId) joinedNow.delete(roomId)
  else joinedNow.clear()
  if (shouldClear(cache.get(), roomId)) cache.clear()
}
