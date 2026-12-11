import type { Room } from '@tailseek/sdk'
import { atom } from 'nanostores'

import { createJsonCache } from '@/features/core/data-access/storage'
import { type StoredJoined, shouldClear } from '@/features/rooms/util/joined-room'

/** The room this account is in, kept so a restart still knows it. The room only: no members, no position. */
const cache = createJsonCache<StoredJoined>('tailseek:joined')

/** Rooms joined in this app run. A room not in here was restored from storage, and must never join by itself. */
const joinedNow = new Set<string>()

/** Restored rooms confirmed by a heartbeat in this run. */
export const $confirmed = atom<readonly string[]>([])

/** Open room screens whose sockets already send heartbeats. */
const screens = new Map<string, number>()

export const readJoined = (): unknown => cache.get()

export const saveJoined = (address: string, room: Room) => {
  joinedNow.add(room.id)
  cache.set({ address, room })
}

export const isRestored = (roomId: string) => !joinedNow.has(roomId)

export const confirmJoined = (roomId: string) => {
  if (!$confirmed.get().includes(roomId)) $confirmed.set([...$confirmed.get(), roomId])
}

export function holdRoomScreen(roomId: string) {
  screens.set(roomId, (screens.get(roomId) ?? 0) + 1)
  return () => {
    const left = (screens.get(roomId) ?? 1) - 1
    if (left > 0) screens.set(roomId, left)
    else screens.delete(roomId)
  }
}

export const isRoomScreenOpen = (roomId: string) => screens.has(roomId)

/** Forgets the stored room of this id, or any room with no id (sign-out). */
export const clearJoined = (roomId?: string) => {
  if (roomId) joinedNow.delete(roomId)
  else joinedNow.clear()
  $confirmed.set(roomId ? $confirmed.get().filter((id) => id !== roomId) : [])
  if (shouldClear(cache.get(), roomId)) cache.clear()
}
