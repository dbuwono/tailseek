import type { SpectateResponse } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { ScrollView, View } from 'react-native'

import { apiFetch, ApiError } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'
import { recordedLine } from '@/features/card/util/card-view'
import { RoomStats } from '@/features/holdings/ui/room-stats'
import { RoomIdentity } from '@/features/rooms/ui/room-identity'
import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'
import { TsButton } from '@/features/ui/ui/ts-button'
import { TsDivider } from '@/features/ui/ui/ts-divider'
import { TsHeader } from '@/features/ui/ui/ts-header'
import { TsScreen } from '@/features/ui/ui/ts-screen'
import { TsBone, TsSkeleton, TsSkeletonHeading, TsSkeletonRows } from '@/features/ui/ui/ts-skeleton'
import { TsState } from '@/features/ui/ui/ts-state'
import { TsText } from '@/features/ui/ui/ts-text'
import { TS_GUTTER } from '@/features/ui/util/ts-colors'
import { withoutDemoPrefix } from '@/features/ui/util/poster-look'

const POLL_MS = 15_000

/** Room preview while its data loads. */
function SpectateSkeleton() {
  return (
    <TsSkeleton label="Loading room" style={{ flex: 1, overflow: 'hidden' }}>
      <View
        style={{
          alignItems: 'center',
          flexDirection: 'row',
          gap: 14,
          paddingHorizontal: TS_GUTTER,
          paddingVertical: 8,
        }}
      >
        <TsBone radius={14} size={64} />
        <View style={{ flex: 1 }}>
          <TsBone line={28} width="62%" />
          <TsBone line={20} width="44%" />
          <TsBone line={20} width="36%" />
        </View>
      </View>
      <View style={{ gap: 4, paddingBottom: 16, paddingHorizontal: TS_GUTTER, paddingTop: 20 }}>
        <TsBone line={20} width={112} />
        <TsBone line={48} width={148} />
        <TsBone line={20} width={136} />
      </View>
      <TsDivider />
      <View style={{ gap: 4, paddingHorizontal: TS_GUTTER, paddingVertical: 16 }}>
        <TsBone line={22} width={104} />
        <TsBone line={34} width={112} />
      </View>
      <TsDivider />
      <TsSkeletonHeading />
      <TsSkeletonRows count={3} leading={40} />
    </TsSkeleton>
  )
}

/** Spectate a public room without joining: live numbers while it is open, the recorded numbers after it closed. */
export function SpectateFeature() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const tabBarSpace = useTabBarSpace()
  const { token } = useSession()
  const { data, error, isPending, refetch } = useQuery({
    queryFn: () => apiFetch<SpectateResponse>(`/rooms/${id}/public`, { token }),
    queryKey: ['spectate', id],
    refetchInterval: (q) => (q.state.data?.recordedAt === null ? POLL_MS : false),
    retry: false,
  })
  const missing = error instanceof ApiError && error.code === 'not_found'
  const live = data?.recordedAt === null

  return (
    <TsScreen>
      <TsHeader onBack={() => router.back()} title={isPending || (data && !missing) ? undefined : 'Room'} />
      {isPending ? <SpectateSkeleton /> : null}
      {missing ? (
        <View style={{ alignItems: 'center', flex: 1, gap: 16, justifyContent: 'center', padding: 32 }}>
          <TsText className="text-center text-ts-text-2">Not public, or no numbers yet.</TsText>
          <TsButton label="Back" onPress={() => router.back()} small variant="secondary" />
        </View>
      ) : null}
      {error && !missing && !data ? (
        <TsState kind="error" onRetry={() => void refetch()} text="Couldn't load this room." />
      ) : null}
      {data && !missing ? (
        <ScrollView contentContainerStyle={{ paddingBottom: tabBarSpace }}>
          <RoomIdentity
            description={data.room.description}
            lines={
              data.recordedAt === null
                ? [`Live · ${data.aggregates.memberCount} here`, 'Walk in to join.']
                : [recordedLine(withoutDemoPrefix(data.room.name), data.recordedAt)]
            }
            live={live ? true : undefined}
            name={data.room.name}
            roomId={data.room.id}
          />
          <RoomStats
            aggregates={data.aggregates}
            // A server from before the logos sends no quotes.
            logos={new Map(data.quotes?.map((q) => [q.token, q.imageUrl]))}
            status={live ? 'open' : 'closed'}
          />
        </ScrollView>
      ) : null}
    </TsScreen>
  )
}
