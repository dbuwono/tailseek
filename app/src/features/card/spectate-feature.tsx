import type { SpectateResponse } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { ScrollView, View } from 'react-native'

import { apiFetch, ApiError } from '@/features/auth/data-access/api-fetch'
import { recordedLine } from '@/features/card/util/card-view'
import { NightSky } from '@/features/pixel/ui/night-sky'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelHeader } from '@/features/pixel/ui/pixel-header'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { RoomStats } from '@/features/holdings/ui/room-stats'

const POLL_MS = 15_000

/** Spectate a public room without joining: live numbers while it is open, the recorded numbers after it closed. */
export function SpectateFeature() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const { data, error, isPending, refetch } = useQuery({
    queryFn: () => apiFetch<SpectateResponse>(`/rooms/${id}/public`),
    queryKey: ['spectate', id],
    refetchInterval: (q) => (q.state.data?.recordedAt === null ? POLL_MS : false),
    retry: false,
  })
  const missing = error instanceof ApiError && error.code === 'not_found'

  return (
    <NightSky>
      <PixelHeader
        onBack={() => router.back()}
        subtitle={data?.recordedAt === null ? 'Walk in to join.' : undefined}
        title={data?.room.name ?? 'Room'}
      />
      <ScrollView contentContainerClassName="gap-4 px-4" contentContainerStyle={{ paddingBottom: 16 }}>
        {isPending ? <PixelText variant="small">Loading…</PixelText> : null}
        {missing ? (
          <View className="gap-3">
            <PixelText>Not public, or no numbers yet.</PixelText>
            <PixelButton label="BACK" onPress={() => router.back()} variant="secondary" />
          </View>
        ) : null}
        {error && !missing && !data ? (
          <View className="gap-3">
            <PixelText>{"Couldn't load this room."}</PixelText>
            <PixelButton label="RETRY" onPress={() => void refetch()} variant="secondary" />
          </View>
        ) : null}
        {data && !missing ? (
          <>
            {data.recordedAt !== null ? (
              <PixelText variant="small">{recordedLine(data.room.name, data.recordedAt)}</PixelText>
            ) : null}
            <RoomStats aggregates={data.aggregates} status={data.recordedAt === null ? 'open' : 'closed'} />
          </>
        ) : null}
      </ScrollView>
    </NightSky>
  )
}
