import type { Contact, VisibleMember } from '@tailseek/sdk'

import { ellipsify } from '../../core/util/ellipsify.ts'

export const memberName = (m: Pick<Contact | VisibleMember, 'address' | 'skrName'>) =>
  m.skrName ?? ellipsify(m.address, 4)
