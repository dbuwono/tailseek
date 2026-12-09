import type { Contact, VisibleMember } from '@tailseek/sdk'

import { ellipsify } from '../../wallet/util/ellipsify.ts'

/** The `.skr` name, else the address shortened to its first and last 4 characters. */
export const memberName = (m: Pick<Contact | VisibleMember, 'address' | 'skrName'>) =>
  m.skrName ?? ellipsify(m.address, 4)
