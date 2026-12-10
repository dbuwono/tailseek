import { useRouter } from 'expo-router'
import { FlatList } from 'react-native'
import Animated, { FadeIn } from 'react-native-reanimated'

import { useSession } from '@/features/auth/data-access/session-provider'
import { useInbox } from '@/features/dm/data-access/use-dm'
import { DmInboxRow } from '@/features/dm/ui/dm-inbox-row'
import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'
import { TsHeader } from '@/features/ui/ui/ts-header'
import { TsLargeTitle } from '@/features/ui/ui/ts-large-title'
import { TsScreen } from '@/features/ui/ui/ts-screen'
import { TsSkeleton, TsSkeletonRows } from '@/features/ui/ui/ts-skeleton'
import { TsState } from '@/features/ui/ui/ts-state'

/** Your chats, the newest message first. Opened from Messages on Me. */
export function DmInboxFeature() {
  const router = useRouter()
  const tabBarSpace = useTabBarSpace()
  const me = useSession().session?.address ?? ''
  const { data, isError, refetch } = useInbox()
  const threads = data?.threads ?? []
  const unread = threads.reduce((n, t) => n + t.unread, 0)

  return (
    <TsScreen bottom={false}>
      <TsHeader onBack={() => router.back()} />
      <TsLargeTitle subtitle={unread > 0 ? `${unread} unread` : null} title="Messages" />
      {/* One fade for the whole list when it first shows; rows that scroll in later stand still. */}
      <Animated.View entering={FadeIn.duration(220)} key={data ? 'list' : 'state'} style={{ flex: 1 }}>
        <FlatList
          ListEmptyComponent={
            data ? (
              <TsState kind="empty" text="Message someone from your network." title="No chats yet" />
            ) : isError ? (
              <TsState kind="error" onRetry={() => void refetch()} text="Messages didn't load." />
            ) : (
              <TsSkeleton label="Loading messages">
                <TsSkeletonRows leading={48} />
              </TsSkeleton>
            )
          }
          contentContainerStyle={{ flexGrow: 1, paddingBottom: tabBarSpace }}
          data={threads}
          keyExtractor={(thread) => thread.peer.address}
          renderItem={({ index, item }) => <DmInboxRow last={index === threads.length - 1} me={me} thread={item} />}
        />
      </Animated.View>
    </TsScreen>
  )
}
