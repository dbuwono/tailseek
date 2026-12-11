import type { Profile, Toggles } from '@tailseek/sdk'

/** Save only overrides so inherited switches can follow their preset defaults. */
export function ownToggles(profile: Profile, defaults: Toggles): Partial<Toggles> {
  return Object.fromEntries(
    Object.entries(profile.toggles).filter(([field, on]) => on !== defaults[field as keyof Toggles]),
  )
}
