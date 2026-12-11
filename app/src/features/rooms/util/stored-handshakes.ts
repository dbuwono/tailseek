import type { HandshakeStatus } from '@tailseek/sdk'

type Stored = { handshakeId: string; signature: string; status: HandshakeStatus | null }

export type StoredHandshakes = { address: string; waves: Record<string, Stored> }

const owned = (stored: unknown, address: string | null | undefined): Record<string, Stored> => {
  const s = stored as Partial<StoredHandshakes> | null | undefined
  return address && s?.address === address && s.waves && typeof s.waves === 'object' ? s.waves : {}
}

/** Check ownership so an account cannot recover another wallet's stored handshake. */
export function seedHandshake(stored: unknown, address: string | null | undefined, waveId: string): Stored | undefined {
  const h = owned(stored, address)[waveId]
  return h && typeof h.handshakeId === 'string' && typeof h.signature === 'string' ? h : undefined
}

export function withHandshake(
  stored: unknown,
  address: string,
  waveId: string,
  handshake: Stored | null,
): StoredHandshakes {
  const { [waveId]: _old, ...rest } = owned(stored, address)
  return { address, waves: handshake ? { ...rest, [waveId]: handshake } : rest }
}

export const sameHandshake = (a: Stored | null | undefined, b: Stored | null | undefined): boolean =>
  (a?.handshakeId ?? null) === (b?.handshakeId ?? null) &&
  (a?.signature ?? null) === (b?.signature ?? null) &&
  (a?.status ?? null) === (b?.status ?? null)
