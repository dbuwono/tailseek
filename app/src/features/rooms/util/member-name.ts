import type { Contact, VisibleMember } from '@tailseek/sdk'

/** The `.skr` name, else the address shortened to its first and last 4 characters. */
export const memberName = (m: Pick<Contact | VisibleMember, 'address' | 'skrName'>) =>
  m.skrName ?? (m.address.length > 8 ? `${m.address.slice(0, 4)}…${m.address.slice(-4)}` : m.address)
