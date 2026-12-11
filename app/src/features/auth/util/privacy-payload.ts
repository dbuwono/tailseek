import type { PickerHolding, Preset, PrivacyUpdate, Profile, Toggles } from '@tailseek/sdk'

import { ownToggles } from './own-toggles.ts'
import { pickerHiddenTokens } from './picker-hidden-tokens.ts'

/** Reset overrides on preset changes so choices from the old preset do not carry over. */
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
