import type { Contact, RoomWave } from '@tailseek/sdk'

export const WAVE_TTL_MS = 10 * 60 * 1000

export type MemberWaveState =
  | { kind: 'none' }
  | { kind: 'waiting' }
  | { kind: 'incoming' }
  | { kind: 'accepted'; contact: Contact; sealed: boolean; waveId: string }

export function applyWave(waves: RoomWave[], msg: { waveId: string; from: string }, me: string): RoomWave[] {
  if (waves.some((w) => w.waveId === msg.waveId)) return waves
  return [{ contact: null, from: msg.from, status: 'pending', to: me, waveId: msg.waveId }, ...waves]
}

export function applyAccepted(waves: RoomWave[], msg: { waveId: string; contact: Contact }, me: string): RoomWave[] {
  if (!waves.some((w) => w.waveId === msg.waveId)) {
    return [
      { contact: msg.contact, from: msg.contact.address, status: 'accepted', to: me, waveId: msg.waveId },
      ...waves,
    ]
  }
  return waves.map((w) => (w.waveId === msg.waveId ? { ...w, contact: msg.contact, status: 'accepted' } : w))
}

/** Keep accepted waves monotonic because the socket can beat the request response. */
export function upsertWave(waves: RoomWave[], wave: RoomWave): RoomWave[] {
  if (!waves.some((w) => w.waveId === wave.waveId)) return [wave, ...waves]
  return waves.map((w) =>
    w.waveId === wave.waveId && w.status !== 'accepted' ? { ...w, contact: wave.contact, status: wave.status } : w,
  )
}

export function removeWave(waves: RoomWave[], waveId: string): RoomWave[] {
  return waves.filter((w) => w.waveId !== waveId)
}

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

export function incomingWaves(waves: RoomWave[], me: string, firstSeen: Map<string, number>, now: number): RoomWave[] {
  return waves.filter(
    (w) => w.status === 'pending' && w.to === me && now - (firstSeen.get(w.waveId) ?? now) < WAVE_TTL_MS,
  )
}

export function takeNewlyAccepted(waves: RoomWave[], seen: Set<string>): RoomWave[] {
  const fresh = waves.filter((w) => w.status === 'accepted' && !seen.has(w.waveId))
  fresh.forEach((w) => seen.add(w.waveId))
  return fresh
}

export function metContacts(waves: RoomWave[]): Contact[] {
  return waves.flatMap((w) => (w.status === 'accepted' && w.sealed && w.contact ? [w.contact] : []))
}

export function metAddresses(waves: RoomWave[], me: string): Set<string> {
  return new Set(waves.flatMap((w) => (w.status === 'accepted' && w.sealed ? [w.from === me ? w.to : w.from] : [])))
}

export function waveErrorMessage(code: string | undefined): string {
  if (code === 'too_many_waves') return '5 waves open. Wait for a reply.'
  if (code === 'forbidden') return 'Switch to Social to wave.'
  if (code === 'not_found') return 'Member not visible.'
  return 'Could not wave. Try again.'
}
