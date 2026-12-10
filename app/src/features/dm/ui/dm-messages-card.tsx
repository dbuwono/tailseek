import { useRouter } from 'expo-router'
import { View } from 'react-native'

import { useInbox } from '@/features/dm/data-access/use-dm'
import { DmUnreadBadge } from '@/features/dm/ui/dm-inbox-row'
import { TsCard } from '@/features/ui/ui/ts-card'
import { TsIcon } from '@/features/ui/ui/ts-icon'
import { TsLineIcon } from '@/features/ui/ui/ts-line-icon'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapSelection } from '@/features/ui/util/haptics'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

/** The Messages entry near the top of Me: the unread count across your chats, and a tap opens the inbox. */
export function DmMessagesCard() {
  const router = useRouter()
  const { data } = useInbox()
  const unread = data?.threads.reduce((n, t) => n + t.unread, 0) ?? 0
  const line =
    unread > 0 ? `${unread} unread` : data && data.threads.length > 0 ? 'All caught up.' : 'Chat with people you met.'
  return (
    <TsPressScale
      accessibilityHint="Opens your messages"
      accessibilityLabel={`Messages. ${line}`}
      accessibilityRole="button"
      onPress={() => {
        tapSelection()
        router.push('/me/messages')
      }}
      style={{ marginHorizontal: TS_GUTTER, marginTop: 20 }}
    >
      <TsCard style={{ paddingHorizontal: 14 }}>
        <View
          style={{
            alignItems: 'center',
            backgroundColor: TS.accentSoft,
            borderRadius: 18,
            height: 36,
            justifyContent: 'center',
            width: 36,
          }}
        >
          <TsLineIcon color={TS.accent} name="chat" size={20} />
        </View>
        <View style={{ flex: 1 }}>
          <TsText variant="rowTitle">Messages</TsText>
          <TsText variant="meta">{line}</TsText>
        </View>
        {unread > 0 ? <DmUnreadBadge count={unread} /> : null}
        <TsIcon color={TS.text3} name="chevron" size={18} strokeWidth={2} />
      </TsCard>
    </TsPressScale>
  )
}
