import type { Profile } from '@tailseek/sdk'

/** `pickerDone`: this wallet has been through the token picker, so a new sign-in goes straight in. */
export type Session = { address: string; expiresAt: number; pickerDone: boolean; profile: Profile; token: string }

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string')

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

/** A stored session of the current shape. An old or damaged one is dropped, so the user signs in again. */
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

/** The session to restore at launch: of the current shape and not expired, else nothing. */
export function restoreSession(stored: unknown, now: number): Session | null {
  return isSession(stored) && stored.expiresAt > now ? stored : null
}

/** The hiddenTokens each wallet saved from the picker. Anything but an address-to-strings map counts as nothing. */
export function parsePicked(stored: unknown): Record<string, string[]> {
  if (!isObject(stored)) return {}
  return Object.fromEntries(Object.entries(stored).filter((entry): entry is [string, string[]] => isStrings(entry[1])))
}

/** This device has saved a picker choice for the wallet, even an empty one: it has been through onboarding before. */
export function hasPickedIn(picked: Record<string, string[]>, address: string): boolean {
  return Object.hasOwn(picked, address)
}

/** A fresh session after `/auth/verify`. The picker is skipped only when the server still holds what this device saved. */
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
