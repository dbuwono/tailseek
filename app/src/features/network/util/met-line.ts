import type { NetworkPerson } from '@tailseek/sdk'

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
  return date ? `Met at ${newest.roomName} · ${date}` : `Met at ${newest.roomName}`
}
