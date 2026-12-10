import type { NetworkPerson } from '@tailseek/sdk'
import { Pressable, View } from 'react-native'

import { ellipsify } from '@/features/core/util/ellipsify'
import { useOpenChat, useOpenProfile } from '@/features/network/data-access/use-open-profile'
import { metLine, metShort } from '@/features/network/util/met-line'
import { TsAvatar } from '@/features/ui/ui/ts-avatar'
import { TsRoomPoster } from '@/features/ui/ui/ts-room-poster'
import { TsRoundButton } from '@/features/ui/ui/ts-round-button'
import { TsSeal } from '@/features/ui/ui/ts-seal'
import { TsTag } from '@/features/ui/ui/ts-tag'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapLight } from '@/features/ui/util/haptics'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

/** The round chat button at the end of a row. */
const CHAT = 40

/**
 * One person of your network: the orb, the name with the seal, and where you last met beside that room's small
 * poster. A tap opens the profile; the round chat button at the right opens the chat. 64 dp tall, at the page gutter,
 * with a hairline below unless it is the `last`.
 */
export function NetworkRow({ last, person }: { last?: boolean; person: NetworkPerson }) {
  const name = person.skrName ?? ellipsify(person.address, 4)
  const newest = person.handshakes[0]
  const openProfile = useOpenProfile()
  const openChat = useOpenChat()
  return (
    <View>
      <Pressable
        accessibilityHint="Opens the profile"
        accessibilityLabel={`${name}${person.verified ? ', verified Seeker' : ''}. ${metLine(person)}`}
        accessibilityRole="button"
        onPress={() => openProfile(person.address)}
        style={({ pressed }) => ({ backgroundColor: pressed ? TS.tabOn : undefined })}
      >
        <View
          style={{
            alignItems: 'center',
            borderBottomColor: TS.line,
            borderBottomWidth: last ? 0 : 1,
            flexDirection: 'row',
            gap: 12,
            height: 64,
            marginHorizontal: TS_GUTTER,
          }}
        >
          <TsAvatar address={person.address} demo={person.demo} size={44} />
          <View style={{ flex: 1 }}>
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 5 }}>
              <TsText numberOfLines={1} style={{ flexShrink: 1, fontSize: 17, lineHeight: 22 }} variant="rowTitle">
                {name}
              </TsText>
              {person.verified ? <TsSeal size={15} /> : null}
              {person.demo ? <TsTag label="DEMO" tone="outline" /> : null}
            </View>
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6, marginTop: 2 }}>
              {newest ? <TsRoomPoster name={newest.roomName} radius={4} roomId={newest.roomId} size={16} /> : null}
              <TsText numberOfLines={1} style={{ flexShrink: 1 }} variant="meta">
                {metShort(person)}
              </TsText>
            </View>
          </View>
          {/* Room for the chat button, which lies over the row as its sibling: inside the row a screen reader could not reach it. */}
          <View style={{ width: CHAT }} />
        </View>
      </Pressable>
      <View
        pointerEvents="box-none"
        style={{ bottom: 0, justifyContent: 'center', position: 'absolute', right: TS_GUTTER, top: 0 }}
      >
        <TsRoundButton
          icon="chat"
          label={`Message ${name}`}
          onPress={() => {
            tapLight()
            openChat(person.address)
          }}
          size={CHAT}
          tone="fill"
        />
      </View>
    </View>
  )
}
