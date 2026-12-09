import type { SpectateResponse } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Pressable, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { apiFetch, ApiError } from '@/features/auth/data-access/api-fetch'
import { recordedLine } from '@/features/card/util/card-view'
import { NightSky } from '@/features/pixel/ui/night-sky'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelIcon } from '@/features/pixel/ui/pixel-art'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'
import { RoomStats } from '@/features/rooms/ui/room-stats'

const POLL_MS = 15_000

/** Spectate a public room without joining: live numbers while it is open, the recorded numbers after it closed. */
export function SpectateFeature() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const insets = useSafeAreaInsets()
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
      <ScrollView
        contentContainerClassName="gap-4 px-4"
        contentContainerStyle={{ paddingBottom: insets.bottom + 16, paddingTop: insets.top + 12 }}
      >
        <View className="flex-row items-center gap-3">
          <Pressable
            accessibilityLabel="Back"
            accessibilityRole="button"
            onPress={() => router.back()}
            style={{ alignItems: 'center', height: 44, justifyContent: 'center', width: 44 }}
          >
            <PixelIcon color={PX.cream} name="back" />
          </Pressable>
          <PixelText accessibilityRole="header" className="flex-1" numberOfLines={1} variant="title">
            {data?.room.name ?? 'Room'}
          </PixelText>
        </View>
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
