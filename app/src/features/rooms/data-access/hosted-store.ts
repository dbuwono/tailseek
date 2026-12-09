import { createJsonCache } from '@/features/core/data-access/storage'
import { type HostedRoom, pruneHosted, upsertHosted } from '@/features/rooms/util/hosted-rooms'

/** The rooms this phone hosts. Only here, never sent anywhere; expired ones are dropped when read. */
const cache = createJsonCache<HostedRoom[]>('tailseek:hosted')

export function readHosted(): HostedRoom[] {
  const stored: unknown = cache.get()
  return pruneHosted(Array.isArray(stored) ? (stored as HostedRoom[]) : [], Date.now())
}

export const saveHosted = (room: HostedRoom) => cache.set(upsertHosted(readHosted(), room))

export const removeHosted = (roomId: string) => cache.set(readHosted().filter((r) => r.roomId !== roomId))
