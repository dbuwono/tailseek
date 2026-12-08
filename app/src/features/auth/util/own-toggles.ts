import type { Profile, Toggles } from '@tailseek/sdk'

/**
 * The switches that differ from the preset's defaults: the only ones the user chose, so the only ones to save.
 * `defaults` is `PRESET_TOGGLES[profile.preset]`; it is passed in because the node test runner cannot load the sdk index.
 */
export function ownToggles(profile: Profile, defaults: Toggles): Partial<Toggles> {
  return Object.fromEntries(
    Object.entries(profile.toggles).filter(([field, on]) => on !== defaults[field as keyof Toggles]),
  )
}
