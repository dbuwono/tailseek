import type { Profile } from '@tailseek/sdk'

export type Session = { address: string; expiresAt: number; pickerDone: boolean; profile: Profile; token: string }

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string')

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

/** Discard incompatible or damaged sessions so the user can sign in again. */
export function isSession(value: unknown): value is Session {
  if (!isObject(value) || !isObject(value.profile)) return false
  const { profile } = value
  return (
    typeof value.address === 'string' &&
    typeof value.token === 'string' &&
    typeof value.expiresAt === 'number' &&
    typeof value.pickerDone === 'boolean' &&
    typeof profile.address === 'string' &&
    typeof profile.preset === 'string' &&
    typeof profile.autoApprove === 'boolean' &&
    isObject(profile.toggles) &&
    isStrings(profile.hiddenTokens)
  )
}

export function restoreSession(stored: unknown, now: number): Session | null {
  return isSession(stored) && stored.expiresAt > now ? stored : null
}

export function parsePicked(stored: unknown): Record<string, string[]> {
  if (!isObject(stored)) return {}
  return Object.fromEntries(Object.entries(stored).filter((entry): entry is [string, string[]] => isStrings(entry[1])))
}

export function hasPickedIn(picked: Record<string, string[]>, address: string): boolean {
  return Object.hasOwn(picked, address)
}

/** Skip the picker only when the server still holds the choices this device saved. */
export function createSession(
  address: string,
  token: string,
  profile: Profile,
  saved: string[] | undefined,
  expiresAt: number,
): Session {
  const pickerDone =
    saved !== undefined &&
    saved.length === profile.hiddenTokens.length &&
    saved.every((hidden) => profile.hiddenTokens.includes(hidden))
  return { address, expiresAt, pickerDone, profile, token }
}
