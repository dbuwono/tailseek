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
