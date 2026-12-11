import type { DmThread } from '@tailseek/sdk'
import { View } from 'react-native'
import Animated, { ZoomIn } from 'react-native-reanimated'

import { inboxPreview } from '@/features/dm/util/dm-thread'
import { timeAgo } from '@/features/feed/util/feed-line'
import { useOpenChat } from '@/features/network/data-access/use-open-profile'
import { memberName } from '@/features/rooms/util/member-name'
import { TsAvatar } from '@/features/ui/ui/ts-avatar'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsSeal } from '@/features/ui/ui/ts-seal'
import { TsTag } from '@/features/ui/ui/ts-tag'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapSelection } from '@/features/ui/util/haptics'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

/** The jade count of unread messages; it pops in when it shows. Decoration: the row's label says the count. */
export function DmUnreadBadge({ count }: { count: number }) {
  return (
    <Animated.View
      accessibilityElementsHidden
      entering={ZoomIn.duration(180)}
      importantForAccessibility="no-hide-descendants"
      style={{
        alignItems: 'center',
        backgroundColor: TS.accent,
        borderRadius: 10,
        height: 20,
        justifyContent: 'center',
        minWidth: 20,
        paddingHorizontal: 6,
      }}
    >
      <TsText className="font-inter-semibold text-ts-surface" style={{ fontSize: 12, lineHeight: 16 }}>
        {count > 99 ? '99+' : String(count)}
      </TsText>
    </Animated.View>
  )
}

/**
 * One thread of the inbox: the orb, the name with the seal, the last message on one line ("You: " when yours), how
 * long ago, and the unread count. Unread threads have the line in the text colour. It shrinks a little while pressed,
 * and a tap ticks and opens the chat.
 */
export function DmInboxRow({ last, me, thread }: { last: boolean; me: string; thread: DmThread }) {
  const openChat = useOpenChat()
  const { peer, unread } = thread
  const name = memberName(peer)
  const preview = inboxPreview(thread.last, me)
  const seen = thread.last.from === me && thread.peerReadUpTo >= thread.last.id
  const ago = timeAgo(thread.last.at)
  return (
    <TsPressScale
      accessibilityHint="Opens the chat"
      accessibilityLabel={[name, preview, seen ? 'Seen' : null, ago, unread > 0 ? `${unread} unread` : null]
        .filter(Boolean)
        .join('. ')}
      accessibilityRole="button"
      onPress={() => {
        tapSelection()
        openChat(peer.address)
      }}
      scale={0.98}
    >
      <View
        style={{
          alignItems: 'center',
          borderBottomColor: TS.line,
          borderBottomWidth: last ? 0 : 1,
          flexDirection: 'row',
          gap: 12,
          height: 72,
          marginHorizontal: TS_GUTTER,
        }}
      >
        <TsAvatar address={peer.address} demo={peer.demo} size={48} />
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4 }}>
            <TsText numberOfLines={1} style={{ flexShrink: 1, fontSize: 17, lineHeight: 22 }} variant="rowTitle">
              {name}
            </TsText>
            {peer.verified ? <TsSeal size={15} /> : null}
            {peer.demo ? <TsTag label="DEMO" tone="outline" /> : null}
            <TsText style={{ marginLeft: 'auto', paddingLeft: 8 }} variant="meta">
              {seen ? `Seen · ${ago}` : ago}
            </TsText>
          </View>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8, minHeight: 20 }}>
            <TsText
              className={unread > 0 ? 'font-inter-medium text-ts-text' : undefined}
              numberOfLines={1}
              style={{ flex: 1 }}
              variant="meta"
            >
              {preview}
            </TsText>
            {unread > 0 ? <DmUnreadBadge count={unread} /> : null}
          </View>
        </View>
      </View>
    </TsPressScale>
  )
}
