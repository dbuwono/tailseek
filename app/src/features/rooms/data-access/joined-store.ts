import type { Room } from '@tailseek/sdk'
import { createMMKV } from 'react-native-mmkv'

import { APP_STORAGE_ID } from '@/features/cluster/data-access/create-cluster-props'
import { createMmkvCache } from '@/features/cluster/data-access/mmkv-cache'

/** The room this phone is in, kept so a restart still knows it. The room only: no members, no position. */
const cache = createMmkvCache<Room>({
  storage: createMMKV({ id: APP_STORAGE_ID }),
  storageKey: 'tailseek:joined',
})

export const readJoined = (): unknown => cache.get()

export const saveJoined = (room: Room) => cache.set(room)

export const clearJoined = (roomId: string) => {
  if ((cache.get() as Room | undefined)?.id === roomId) cache.clear()
}
