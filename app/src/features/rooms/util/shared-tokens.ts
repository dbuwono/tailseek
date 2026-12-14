import type { PickerHolding, TokenMetrics, TokenQuote, VisibleMember } from '@tailseek/sdk'

const SHOWN = 3

/** Build one index per room so matching members does not rescan the user's tokens. */
export function ownTokens(mine: readonly PickerHolding[]): Map<string, string> {
  return new Map(mine.filter((h) => !h.isStable).map((h) => [h.token, h.symbol]))
}

export function sharedWith(own: ReadonlyMap<string, string>, theirs: readonly Partial<TokenMetrics>[]): string[] {
  const shared = new Map<string, string>()
  for (const h of theirs) {
    const symbol = h.token ? own.get(h.token) : undefined
    if (h.token && symbol !== undefined) shared.set(h.token, symbol)
  }
  return [...shared.values()]
}

/** Match only visible mints so common-token counts cannot reveal hidden holdings. */
export function sharedTokens(mine: readonly PickerHolding[], theirs: readonly Partial<TokenMetrics>[]): string[] {
  return sharedWith(ownTokens(mine), theirs)
}

export function sharedTokenItems(
  mine: readonly PickerHolding[],
  theirs: readonly Partial<TokenMetrics>[],
  quotes: readonly Pick<TokenQuote, 'imageUrl' | 'token'>[],
): { imageUrl: string | null; symbol: string }[] {
  const own = ownTokens(mine)
  const seen = new Set<string>()
  const items: { imageUrl: string | null; symbol: string }[] = []
  for (const h of theirs) {
    const symbol = h.token ? own.get(h.token) : undefined
    if (!h.token || symbol === undefined || seen.has(h.token)) continue
    seen.add(h.token)
    items.push({ imageUrl: quotes.find((q) => q.token === h.token)?.imageUrl ?? null, symbol })
  }
  return items
}

/** Take logos from the viewer's own quotes: every shared token is one the viewer holds. */
export function sharedWithMember(
  mine: readonly PickerHolding[] | undefined,
  quotes: readonly Pick<TokenQuote, 'imageUrl' | 'token'>[] | undefined,
  members: readonly Pick<VisibleMember, 'address' | 'holdings'>[],
  address: string,
): { imageUrl: string | null; symbol: string }[] {
  const member = members.find((m) => m.address === address)
  return mine && member ? sharedTokenItems(mine, member.holdings, quotes ?? []) : []
}

export function sharedTokenChips(symbols: readonly string[]): { more: number; shown: string[] } {
  return { more: Math.max(0, symbols.length - SHOWN), shown: symbols.slice(0, SHOWN) }
}

export function sharedTokensLabel(symbols: readonly string[]): string {
  const { more, shown } = sharedTokenChips(symbols)
  const tail = more > 0 ? `${more} more` : shown.length > 1 ? shown.pop() : undefined
  return `You both hold ${shown.join(', ')}${tail ? ` and ${tail}` : ''}`
}
