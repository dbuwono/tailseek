import type { JoinResponse } from '@tailseek/sdk'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Pressable, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useSession } from '@/features/auth/data-access/session-provider'
import { NightSky } from '@/features/pixel/ui/night-sky'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelChip } from '@/features/pixel/ui/pixel-chip'
import { PixelIcon } from '@/features/pixel/ui/pixel-art'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'
import { formatClosesIn } from '@/features/rooms/format-closes-in'

const short = (address: string) => (address.length > 8 ? `${address.slice(0, 4)}…${address.slice(-4)}` : address)

/** The room you joined: header, counts and the visible members from the join response. Leaving is LEAVE only. */
export function RoomFeature() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const client = useQueryClient()
  const { authFetch } = useSession()
  const { data } = useQuery<JoinResponse>({
    enabled: false,
    queryFn: () => Promise.reject(new Error('The room is filled by joining.')),
    queryKey: ['room', id],
  })
  // If leave fails, still go back: the server times members out.
  const leave = useMutation({
    mutationFn: () => authFetch(`/rooms/${id}/leave`, { method: 'POST' }),
    onSettled: () => {
      client.removeQueries({ queryKey: ['room', id] })
      void client.invalidateQueries({ queryKey: ['rooms'] })
      router.back()
    },
  })

  const back = (
    <Pressable accessibilityLabel="Back" accessibilityRole="button" hitSlop={12} onPress={() => router.back()}>
      <PixelIcon color={PX.cream} name="back" />
    </Pressable>
  )

  if (!data) {
    return (
      <NightSky>
        <View className="flex-1 items-center justify-center gap-4 p-6">
          <PixelText accessibilityRole="header" variant="title">
            You left this room.
          </PixelText>
          <PixelButton label="BACK" onPress={() => router.back()} />
        </View>
      </NightSky>
    )
  }

  const { aggregates, members, room } = data
  return (
    <NightSky>
      <View className="flex-row items-center gap-3 px-4 pb-3" style={{ paddingTop: insets.top + 16 }}>
        {back}
        <View className="flex-1 gap-1">
          <PixelText accessibilityRole="header" numberOfLines={1} variant="title">
            {room.name}
          </PixelText>
          <PixelText style={{ color: PX.dim }} variant="small">
            {formatClosesIn(room.closesAt)}
          </PixelText>
        </View>
      </View>
      <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 24, paddingHorizontal: 16 }}>
        <View className="flex-row gap-2">
          <PixelChip label={`${aggregates.memberCount} inside`.toUpperCase()} />
          <PixelChip label={`${aggregates.ghostCount} ghosts`.toUpperCase()} tone="violet" />
        </View>
        <PixelPanel>
          <View className="gap-3 p-3">
            {members.length === 0 ? (
              <PixelText variant="small">Nobody visible yet. Ghosts count above.</PixelText>
            ) : (
              members.map((m) => (
                <View className="flex-row items-center gap-2" key={m.address}>
                  <PixelText className="flex-1" numberOfLines={1}>
                    {m.skrName ?? short(m.address)}
                  </PixelText>
                  <PixelChip label={m.preset.toUpperCase()} tone="violet" />
                  {m.verified ? <PixelChip label="VERIFIED" tone="check" /> : null}
                </View>
              ))
            )}
          </View>
        </PixelPanel>
        {/* ponytail: the radar and live member updates come with the WebSocket (A5). */}
        <PixelPanel>
          <View className="items-center p-6">
            <PixelText style={{ color: PX.dim }} variant="label">
              RADAR · next
            </PixelText>
          </View>
        </PixelPanel>
        <PixelButton disabled={leave.isPending} label="LEAVE" onPress={() => leave.mutate()} variant="danger" />
      </ScrollView>
    </NightSky>
  )
}
