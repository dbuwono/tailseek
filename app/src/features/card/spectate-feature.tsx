import type { SpectateResponse } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { ScrollView, View } from 'react-native'

import { apiFetch, ApiError } from '@/features/auth/data-access/api-fetch'
import { recordedLine } from '@/features/card/util/card-view'
import { RoomStats } from '@/features/holdings/ui/room-stats'
import { RoomIdentity } from '@/features/rooms/ui/room-identity'
import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'
import { TsButton } from '@/features/ui/ui/ts-button'
import { TsHeader } from '@/features/ui/ui/ts-header'
import { TsScreen } from '@/features/ui/ui/ts-screen'
import { TsState } from '@/features/ui/ui/ts-state'
import { TsText } from '@/features/ui/ui/ts-text'

const POLL_MS = 15_000

/** Spectate a public room without joining: live numbers while it is open, the recorded numbers after it closed. */
export function SpectateFeature() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const tabBarSpace = useTabBarSpace()
  const { data, error, isPending, refetch } = useQuery({
    queryFn: () => apiFetch<SpectateResponse>(`/rooms/${id}/public`),
    queryKey: ['spectate', id],
    refetchInterval: (q) => (q.state.data?.recordedAt === null ? POLL_MS : false),
    retry: false,
  })
  const missing = error instanceof ApiError && error.code === 'not_found'
  const live = data?.recordedAt === null

  return (
    <TsScreen>
      <TsHeader onBack={() => router.back()} title={data && !missing ? undefined : 'Room'} />
      {isPending ? <TsState kind="loading" /> : null}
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
                : [recordedLine(data.room.name, data.recordedAt)]
            }
            live={live ? true : undefined}
            name={data.room.name}
            roomId={data.room.id}
          />
          <RoomStats aggregates={data.aggregates} status={live ? 'open' : 'closed'} />
        </ScrollView>
      ) : null}
    </TsScreen>
  )
}
