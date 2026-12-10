import type { PickerHolding, Preset, PrivacyUpdate, Profile, Toggles } from '@tailseek/sdk'

import { ownToggles } from './own-toggles.ts'
import { pickerHiddenTokens } from './picker-hidden-tokens.ts'

/**
 * What the last Continue of the picker saves. A kept preset keeps the user's own switches; a new preset starts from
 * its defaults, so the switches of the old one do not carry over. `defaults` is `PRESET_TOGGLES[profile.preset]`; it
 * is passed in because the node test runner cannot load the sdk index.
 * ponytail: tell the user that switches reset, or carry them over, when Customize ships.
 */
export function privacyPayload(
  profile: Profile,
  holdings: PickerHolding[],
  off: ReadonlySet<string>,
  preset: Preset,
  defaults: Toggles,
): PrivacyUpdate {
  return {
    autoApprove: profile.autoApprove,
    hiddenTokens: pickerHiddenTokens(holdings, off, profile.hiddenTokens),
    preset,
    toggles: preset === profile.preset ? ownToggles(profile, defaults) : {},
  }
}
