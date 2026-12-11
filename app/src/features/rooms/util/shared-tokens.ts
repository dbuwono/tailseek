import type { PickerHolding, TokenMetrics, TokenQuote } from '@tailseek/sdk'

const SHOWN = 3

/** Your tokens that can match, mint to symbol. Stablecoins never count. Build it once for a whole room. */
export function ownTokens(mine: readonly PickerHolding[]): Map<string, string> {
  return new Map(mine.filter((h) => !h.isStable).map((h) => [h.token, h.symbol]))
}

/** `sharedTokens` against a map from `ownTokens`, for a loop over many members. */
export function sharedWith(own: ReadonlyMap<string, string>, theirs: readonly Partial<TokenMetrics>[]): string[] {
  const shared = new Map<string, string>()
  for (const h of theirs) {
    const symbol = h.token ? own.get(h.token) : undefined
    if (h.token && symbol !== undefined) shared.set(h.token, symbol)
  }
  return [...shared.values()]
}

/**
 * The symbols of the tokens both people hold, in the order of the member's card. A member's token that the card hides
 * has no mint and cannot match. Stablecoins never count.
 */
export function sharedTokens(mine: readonly PickerHolding[], theirs: readonly Partial<TokenMetrics>[]): string[] {
  return sharedWith(ownTokens(mine), theirs)
}

/** The shared tokens with their logo (from the member's quotes; none when the quote has no image), same order as `sharedTokens`. */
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

/** The first 3 symbols as chips, and how many are left for the `+N` chip. */
export function sharedTokenChips(symbols: readonly string[]): { more: number; shown: string[] } {
  return { more: Math.max(0, symbols.length - SHOWN), shown: symbols.slice(0, SHOWN) }
}

/** What a screen reader says for the row: "You both hold JUP, BONK and 2 more". */
export function sharedTokensLabel(symbols: readonly string[]): string {
  const { more, shown } = sharedTokenChips(symbols)
  const tail = more > 0 ? `${more} more` : shown.length > 1 ? shown.pop() : undefined
  return `You both hold ${shown.join(', ')}${tail ? ` and ${tail}` : ''}`
}
