import type { Contact, VisibleMember } from '@tailseek/sdk'
import { View } from 'react-native'

import { useOpenProfile } from '@/features/network/data-access/use-open-profile'
import { memberName } from '@/features/rooms/util/member-name'
import { TsAvatar } from '@/features/ui/ui/ts-avatar'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsRow } from '@/features/ui/ui/ts-row'
import { TsSectionHeader } from '@/features/ui/ui/ts-section-header'
import { TsTag } from '@/features/ui/ui/ts-tag'
import { tapSelection } from '@/features/ui/util/haptics'

type Props = {
  contacts: Contact[]

  members: VisibleMember[]
  onSelect: (address: string) => void
}

/**
 * A sealed handshake adds someone to Met; rows open their card if present, otherwise their profile.
 */
export function RoomMet({ contacts, members, onSelect }: Props) {
  const openProfile = useOpenProfile()
  if (contacts.length === 0) return null
  return (
    <View>
      <TsSectionHeader secondary={String(contacts.length)} title="Met" />
      {contacts.map((c, i) => {
        const here = members.some((m) => m.address === c.address)
        return (
          <TsPressScale
            accessibilityHint={here ? 'Opens the card' : 'Opens the profile'}
            accessibilityLabel={memberName(c)}
            accessibilityRole="button"
            key={c.address}
            onPress={() => {
              tapSelection()
              if (here) onSelect(c.address)
              else openProfile(c.address)
            }}
            scale={0.98}
          >
            <TsRow
              chevron
              last={i === contacts.length - 1}
              leading={<TsAvatar address={c.address} demo={c.demo} />}
              subtitle={here ? (c.meetPoint ?? 'Here now') : 'Left the room'}
              title={memberName(c)}
              titleAfter={c.demo ? <TsTag label="DEMO" tone="outline" /> : undefined}
            />
          </TsPressScale>
        )
      })}
    </View>
  )
}
