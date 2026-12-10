import type { NetworkPerson } from '@tailseek/sdk'

import { withoutDemoPrefix } from '../../ui/util/poster-look.ts'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "12 Dec" in the phone's time zone; with the year when it is not this year; empty for a time that does not parse. */
export function shortDate(iso: string, now = new Date()) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const day = `${d.getDate()} ${MONTHS[d.getMonth()]}`
  return d.getFullYear() === now.getFullYear() ? day : `${day} ${d.getFullYear()}`
}

/** The second line of a network row, from the newest handshake: "Met at Solana Jakarta · 12 Dec". */
export function metLine(person: Pick<NetworkPerson, 'handshakes' | 'metAt'>, now = new Date()) {
  const newest = person.handshakes[0]
  const date = shortDate(newest?.at ?? person.metAt, now)
  if (!newest) return date ? `Met ${date}` : 'Met'
  return date
    ? `Met at ${withoutDemoPrefix(newest.roomName)} · ${date}`
    : `Met at ${withoutDemoPrefix(newest.roomName)}`
}

/** The short form under a name, beside the room's poster: "Solana Jakarta · 12 Dec"; "Met" with nothing to say. */
export function metShort(person: Pick<NetworkPerson, 'handshakes' | 'metAt'>, now = new Date()) {
  const newest = person.handshakes[0]
  return (
    [newest && withoutDemoPrefix(newest.roomName), shortDate(newest?.at ?? person.metAt, now)]
      .filter(Boolean)
      .join(' · ') || 'Met'
  )
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]
const WEEK_MS = 7 * 24 * 60 * 60 * 1000
const monthIndex = (d: Date) => d.getFullYear() * 12 + d.getMonth()

/**
 * The network list under headings by when you last met: "This week" (the last 7 days), then this month and the month
 * before by name, then "Earlier". The people keep their order inside a section; a section with nobody is left out. A
 * time that does not parse goes to "Earlier".
 */
export function networkSections<P extends Pick<NetworkPerson, 'handshakes' | 'metAt'>>(
  people: readonly P[],
  now = new Date(),
): { data: P[]; title: string }[] {
  const sections = new Map<number, { data: P[]; title: string }>()
  for (const person of people) {
    const d = new Date(person.handshakes[0]?.at ?? person.metAt)
    // A time ahead of the phone's clock counts as now, so it cannot sort before "This week".
    const back = Math.max(0, monthIndex(now) - monthIndex(d))
    const [rank, title] = Number.isNaN(d.getTime())
      ? [3, 'Earlier']
      : now.getTime() - d.getTime() < WEEK_MS
        ? [0, 'This week']
        : back <= 1
          ? [1 + back, MONTH_NAMES[d.getMonth()]]
          : [3, 'Earlier']
    const section = sections.get(rank) ?? { data: [], title }
    section.data.push(person)
    sections.set(rank, section)
  }
  return [...sections.entries()].sort(([a], [b]) => a - b).map(([, section]) => section)
}
