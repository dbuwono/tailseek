import type { SpectateResponse } from '@tailseek/sdk'
import { atom } from 'nanostores'

import { apiFetch } from '@/features/auth/data-access/api-fetch'

const NAME_WAIT_MS = 3000

/** The room of a link that opened the app, kept in memory so it waits through Connect and sign-in. */
export const $roomLink = atom<string | null>(null)

/** Opens the room's name when it is public (the server tells only public rooms); a private room is "Private room". */
export async function roomName(id: string) {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const found = await Promise.race([
      apiFetch<SpectateResponse>(`/rooms/${id}/public`),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('slow')), NAME_WAIT_MS)
      }),
    ])
    return found.room.name
  } catch {
    return 'Private room'
  } finally {
    clearTimeout(timer)
  }
}
