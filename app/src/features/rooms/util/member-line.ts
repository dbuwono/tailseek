import type { PickerHolding, VisibleMember } from '@tailseek/sdk'

import { sharedTokens } from './shared-tokens.ts'

type Shown = Pick<VisibleMember, 'holdings' | 'preset'>

const capital = (s: string) => s[0].toUpperCase() + s.slice(1)

const inCommon = (m: Shown, mine: readonly PickerHolding[] | undefined) =>
  mine ? sharedTokens(mine, m.holdings).length : 0

/** "Holds JUP, BONK, WIF": the first 3 symbols the card shows; null when it shows none. */
function holdsLine(m: Shown): string | null {
  const symbols = m.holdings.flatMap((h) => (h.symbol ? [h.symbol] : []))
  return symbols.length > 0 ? `Holds ${symbols.slice(0, 3).join(', ')}` : null
}

/** "Social card", "Open card", "Ghost card". */
export const presetLine = (preset: string) => `${capital(preset)} card`

/**
 * The grey line under a member in the People list, the strongest thing the card shows: "2 in common", else the first
 * tier ("Diamond on JUP"), else the symbols ("Holds JUP, BONK"), else the kind of card. `mine` is undefined while your
 * own tokens load.
 */
export function memberLine(m: Shown, mine: readonly PickerHolding[] | undefined): string {
  const common = inCommon(m, mine)
  if (common > 0) return `${common} in common`
  const top = m.holdings.find((h) => h.tier && h.symbol)
  if (top?.tier && top.symbol) return `${capital(top.tier)} on ${top.symbol}`
  return holdsLine(m) ?? presetLine(m.preset)
}

/** The grey line of an incoming wave: "Holds JUP, BONK · 2 in common". A part with nothing to say is left out. */
export function waveLine(m: Shown, mine: readonly PickerHolding[] | undefined): string | null {
  const common = inCommon(m, mine)
  const parts = [holdsLine(m), common > 0 ? `${common} in common` : null].filter((p) => p !== null)
  return parts.length > 0 ? parts.join(' · ') : null
}

/** Who is here, next to the avatar stack: "rina.skr", "rina.skr and budi.skr", "rina.skr, budi.skr and 6 others". */
export function hereLine(names: readonly string[]): string {
  if (names.length <= 2) return names.join(' and ')
  const others = names.length - 2
  return `${names[0]}, ${names[1]} and ${others} ${others === 1 ? 'other' : 'others'}`
}
