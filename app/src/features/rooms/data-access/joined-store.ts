import type { Room } from '@tailseek/sdk'

import { createJsonCache } from '@/features/core/data-access/storage'
import { type StoredJoined, shouldClear } from '@/features/rooms/util/joined-room'

/** The room this account is in, kept so a restart still knows it. The room only: no members, no position. */
const cache = createJsonCache<StoredJoined>('tailseek:joined')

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
