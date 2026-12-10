export type FeedDay = 'TODAY' | 'YESTERDAY' | 'THIS WEEK' | 'EARLIER'

/**
 * The day group of a time, by calendar days in the phone's time zone: today (and anything later), yesterday, the five
 * days before that, then earlier. A time that does not parse is earlier.
 */
export function feedDay(iso: string, now = new Date()): FeedDay {
  const t = new Date(iso).getTime()
  // Local midnight `back` days ago; the Date constructor keeps this right across a daylight-saving change.
  const midnight = (back: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - back).getTime()
  if (t >= midnight(0)) return 'TODAY'
  if (t >= midnight(1)) return 'YESTERDAY'
  if (t >= midnight(6)) return 'THIS WEEK'
  return 'EARLIER'
}

/** The heading of a day group in two tones: "Today", "Yesterday" with its short weekday ("Wed"), "This week", "Earlier". */
export function feedHeading(day: FeedDay, now = new Date()): { primary: string; secondary?: string } {
  if (day !== 'YESTERDAY') return { primary: day[0] + day.slice(1).toLowerCase() }
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  return { primary: 'Yesterday', secondary: yesterday.toLocaleDateString('en-US', { weekday: 'short' }) }
}

/** The kinds of feed item behind each filter chip; `null` is All. */
export const FEED_FILTERS = [
  { kind: null, label: 'All' },
  { kind: 'holding', label: 'Tokens' },
  { kind: 'event', label: 'Events' },
  { kind: 'badge', label: 'Badges' },
] as const
export type FeedFilter = (typeof FEED_FILTERS)[number]['kind']

/** The items under their day labels, in the order they came (newest first). A day with no item has no section. */
export function feedSections<T extends { at: string }>(
  items: readonly T[],
  now = new Date(),
): { data: T[]; title: FeedDay }[] {
  const sections: { data: T[]; title: FeedDay }[] = []
  for (const item of items) {
    const title = feedDay(item.at, now)
    const last = sections.at(-1)
    if (last?.title === title) last.data.push(item)
    else sections.push({ data: [item], title })
  }
  return sections
}
