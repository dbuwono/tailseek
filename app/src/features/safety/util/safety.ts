import type { JoinResponse, RoomWave } from '@tailseek/sdk'

import { errorCode } from '../../auth/data-access/api-fetch.ts'

export const REASON_MAX = 500

/** The reason as sent: trimmed. */
export function cleanReason(reason: string): string {
  return reason.trim()
}

/** Characters as the server counts them: code points of the trimmed reason. */
export function reasonLength(reason: string): number {
  return Array.from(cleanReason(reason)).length
}

/** A reason can be sent when it is not empty and at most 500 code points after trimming. */
export function reasonValid(reason: string): boolean {
  const n = reasonLength(reason)
  return n >= 1 && n <= REASON_MAX
}

/** The room without one member; the same object when that member is not in it. */
export function withoutMember(room: JoinResponse, address: string): JoinResponse {
  if (!room.members.some((m) => m.address === address)) return room
  return { ...room, members: room.members.filter((m) => m.address !== address) }
}

/** The waves without the ones between you and `address`, in either direction. */
export function withoutWavesWith(waves: RoomWave[], me: string, address: string): RoomWave[] {
  return waves.filter((w) => !((w.from === me && w.to === address) || (w.from === address && w.to === me)))
}

/** Deleting is done on 204 and on 401: the account is gone either way. */
export function deleteDone(error: unknown): boolean {
  return error === null || errorCode(error) === 'unauthorized'
}
