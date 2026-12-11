import type { JoinResponse, RoomWave } from '@tailseek/sdk'

import { errorCode } from '../../auth/data-access/api-fetch.ts'

export const REASON_MAX = 500

export function cleanReason(reason: string): string {
  return reason.trim()
}

/** Count code points so client validation agrees with the server on emoji. */
export function reasonLength(reason: string): number {
  return Array.from(cleanReason(reason)).length
}

export function reasonValid(reason: string): boolean {
  const n = reasonLength(reason)
  return n >= 1 && n <= REASON_MAX
}

export function withoutMember(room: JoinResponse, address: string): JoinResponse {
  if (!room.members.some((m) => m.address === address)) return room
  return { ...room, members: room.members.filter((m) => m.address !== address) }
}

export function withoutWavesWith(waves: RoomWave[], me: string, address: string): RoomWave[] {
  return waves.filter((w) => !((w.from === me && w.to === address) || (w.from === address && w.to === me)))
}

/** Treat an expired session as locally signed out so deletion does not leave cached account data behind. */
export function deleteDone(error: unknown): boolean {
  return error === null || errorCode(error) === 'unauthorized'
}
