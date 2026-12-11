import type { PickerHolding, VisibleMember } from '@tailseek/sdk'

import { sharedTokens } from './shared-tokens.ts'

type Shown = Pick<VisibleMember, 'holdings' | 'preset'>

const capital = (s: string) => s[0].toUpperCase() + s.slice(1)

const inCommon = (m: Shown, mine: readonly PickerHolding[] | undefined) =>
  mine ? sharedTokens(mine, m.holdings).length : 0

function holdsLine(m: Shown): string | null {
  const symbols = m.holdings.flatMap((h) => (h.symbol ? [h.symbol] : []))
  return symbols.length > 0 ? `Holds ${symbols.slice(0, 3).join(', ')}` : null
}

export const presetLine = (preset: string) => `${capital(preset)} card`

export function memberLine(m: Shown, mine: readonly PickerHolding[] | undefined): string {
  const common = inCommon(m, mine)
  if (common > 0) return `${common} in common`
  const top = m.holdings.find((h) => h.tier && h.symbol)
  if (top?.tier && top.symbol) return `${capital(top.tier)} on ${top.symbol}`
  return holdsLine(m) ?? presetLine(m.preset)
}

export function waveLine(m: Shown, mine: readonly PickerHolding[] | undefined): string | null {
  const common = inCommon(m, mine)
  const parts = [holdsLine(m), common > 0 ? `${common} in common` : null].filter((p) => p !== null)
  return parts.length > 0 ? parts.join(' · ') : null
}

export function hereLine(names: readonly string[]): string {
  if (names.length <= 2) return names.join(' and ')
  const others = names.length - 2
  return `${names[0]}, ${names[1]} and ${others} ${others === 1 ? 'other' : 'others'}`
}
