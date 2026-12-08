import type { PickerHolding } from '@tailseek/sdk'

/**
 * The `hiddenTokens` to save: tokens that left the list stay hidden, stablecoins are always hidden, and so is every
 * token the user switched off.
 */
export function pickerHiddenTokens(
  holdings: PickerHolding[],
  off: ReadonlySet<string>,
  previous: readonly string[],
): string[] {
  const listed = new Set(holdings.map((h) => h.token))
  const hidden = previous.filter((t) => !listed.has(t))
  for (const h of holdings) if (h.isStable || off.has(h.token)) hidden.push(h.token)
  return [...new Set(hidden)]
}
