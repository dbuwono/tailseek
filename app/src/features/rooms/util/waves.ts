import type { Contact, RoomWave } from '@tailseek/sdk'

/** A pending wave to you stops being offered this long after the app first saw it; the server expires it then. */
export const WAVE_TTL_MS = 10 * 60 * 1000

/** `sealed` on an accepted wave: its handshake is complete, so the two met (a wave alone is not meeting). */
export type MemberWaveState =
  | { kind: 'none' }
  | { kind: 'waiting' }
  | { kind: 'incoming' }
  | { kind: 'accepted'; contact: Contact; sealed: boolean; waveId: string }

/** Adds a wave that arrived by `wave` message: pending, to you. A wave already known stays as it is. */
export function applyWave(waves: RoomWave[], msg: { waveId: string; from: string }, me: string): RoomWave[] {
  if (waves.some((w) => w.waveId === msg.waveId)) return waves
  return [{ contact: null, from: msg.from, status: 'pending', to: me, waveId: msg.waveId }, ...waves]
}

/** Marks a wave accepted with the other person's contact; adds it, from that person to you, when it is not known. */
export function applyAccepted(waves: RoomWave[], msg: { waveId: string; contact: Contact }, me: string): RoomWave[] {
  if (!waves.some((w) => w.waveId === msg.waveId)) {
    return [
      { contact: msg.contact, from: msg.contact.address, status: 'accepted', to: me, waveId: msg.waveId },
      ...waves,
    ]
  }
  return waves.map((w) => (w.waveId === msg.waveId ? { ...w, contact: msg.contact, status: 'accepted' } : w))
}

/**
 * Puts the answer of a wave request into the list: a known wave takes the new status and contact, else it is added. An
 * accepted wave stays accepted, because a `wave_accepted` message can arrive before the answer.
 */
export function upsertWave(waves: RoomWave[], wave: RoomWave): RoomWave[] {
  if (!waves.some((w) => w.waveId === wave.waveId)) return [wave, ...waves]
  return waves.map((w) =>
    w.waveId === wave.waveId && w.status !== 'accepted' ? { ...w, contact: wave.contact, status: wave.status } : w,
  )
}

export function removeWave(waves: RoomWave[], waveId: string): RoomWave[] {
  return waves.filter((w) => w.waveId !== waveId)
}

/** Where one member stands with you: an accepted wave first, then a pending one in either direction that is under 10 minutes old. */
export function memberWaveState(
  waves: RoomWave[],
  me: string,
  address: string,
  firstSeen: Map<string, number>,
  now: number,
): MemberWaveState {
  const pair = waves.filter((w) => (w.from === me && w.to === address) || (w.from === address && w.to === me))
  const accepted = pair.find((w) => w.status === 'accepted')
  if (accepted)
    return {
      contact: accepted.contact ?? { address, demo: false, meetPoint: null, skrName: null },
      kind: 'accepted',
      sealed: accepted.sealed === true,
      waveId: accepted.waveId,
    }
  const pending = pair.find((w) => w.status === 'pending' && now - (firstSeen.get(w.waveId) ?? now) < WAVE_TTL_MS)
  if (!pending) return { kind: 'none' }
  return { kind: pending.to === me ? 'incoming' : 'waiting' }
}

/** Pending waves to you that were first seen less than 10 minutes ago, in list order (newest first). */
export function incomingWaves(waves: RoomWave[], me: string, firstSeen: Map<string, number>, now: number): RoomWave[] {
  return waves.filter(
    (w) => w.status === 'pending' && w.to === me && now - (firstSeen.get(w.waveId) ?? now) < WAVE_TTL_MS,
  )
}

/** Records the accepted waves in `seen` and returns the ones that were not there before. */
export function takeNewlyAccepted(waves: RoomWave[], seen: Set<string>): RoomWave[] {
  const fresh = waves.filter((w) => w.status === 'accepted' && !seen.has(w.waveId))
  fresh.forEach((w) => seen.add(w.waveId))
  return fresh
}

/** The people you met in the room, by a sealed handshake, that have a contact: the Met list. */
export function metContacts(waves: RoomWave[]): Contact[] {
  return waves.flatMap((w) => (w.status === 'accepted' && w.sealed && w.contact ? [w.contact] : []))
}

/** The addresses of the people you met in the room, by a sealed handshake. */
export function metAddresses(waves: RoomWave[], me: string): Set<string> {
  return new Set(waves.flatMap((w) => (w.status === 'accepted' && w.sealed ? [w.from === me ? w.to : w.from] : [])))
}

/** What to tell the user when a wave request fails. */
export function waveErrorMessage(code: string | undefined): string {
  if (code === 'too_many_waves') return '5 waves open. Wait for a reply.'
  if (code === 'forbidden') return 'Switch to Social to wave.'
  if (code === 'not_found') return 'Member not visible.'
  return 'Could not wave. Try again.'
}
