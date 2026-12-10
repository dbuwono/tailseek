import type { Contact } from '@tailseek/sdk'
import { View } from 'react-native'

import { memberName } from '@/features/rooms/util/member-name'
import { TsAvatar } from '@/features/ui/ui/ts-avatar'
import { TsRow } from '@/features/ui/ui/ts-row'
import { TsSectionHeader } from '@/features/ui/ui/ts-section-header'
import { TsTag } from '@/features/ui/ui/ts-tag'

/** The people you met in this room, with their meet point; they stay here after they leave. Nothing while there are none. */
export function RoomMet({ contacts }: { contacts: Contact[] }) {
  if (contacts.length === 0) return null
  return (
    <View>
      <TsSectionHeader secondary={String(contacts.length)} title="Met" />
      {contacts.map((c, i) => (
        <TsRow
          key={c.address}
          last={i === contacts.length - 1}
          leading={<TsAvatar address={c.address} demo={c.demo} />}
          subtitle={c.meetPoint ?? 'No meet point'}
          title={memberName(c)}
          titleAfter={c.demo ? <TsTag label="DEMO" tone="outline" /> : undefined}
        />
      ))}
    </View>
  )
}
