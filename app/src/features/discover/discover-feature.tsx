import type { PublicRoom, PublicRoomsResponse } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Linking, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { apiFetch, type ApiError } from '@/features/auth/data-access/api-fetch'
import { DiscoverMap } from '@/features/discover/ui/discover-map'
import { useLocationFix } from '@/features/discover/data-access/use-location-fix'
import { formatDistance } from '@/features/discover/util/format-distance'
import { pickRoom } from '@/features/discover/util/pick-room'
import { NightSky } from '@/features/pixel/ui/night-sky'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelChip } from '@/features/pixel/ui/pixel-chip'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PixelToast, TaliSays } from '@/features/pixel/ui/pixel-toast'
import { PX } from '@/features/pixel/util/pixel-colors'

const POLL_MS = 30_000
const NOTE_MS = 3000

/** The Discover tab: live public rooms near you, nearest first. */
export function DiscoverFeature() {
  const insets = useSafeAreaInsets()
  const loc = useLocationFix()
  const [note, setNote] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const rooms = useQuery({
    queryFn: () => apiFetch<PublicRoomsResponse>('/rooms/public'),
    queryKey: ['rooms', 'public'],
    refetchInterval: POLL_MS,
    retry: false,
  })

  const { fix, accuracyM } = loc
  const list: PublicRoom[] = rooms.data?.rooms ?? []
  const picked = fix ? pickRoom(list, fix, accuracyM ?? 0) : null
  const insideIds = new Set(picked?.inside.map((r) => r.id))
  const rows = picked ? picked.ranked : list.map((room) => ({ distanceM: null, room }))

  useEffect(() => {
    if (!note) return
    const id = setTimeout(() => setNote(null), NOTE_MS)
    return () => clearTimeout(id)
  }, [note])

  // ponytail: toasts until create and join land, in their own tasks.
  const create = () => setNote('Creating rooms comes next.')
  const join = () => setNote('Joining comes next.')

  return (
    <NightSky>
      <ScrollView
        contentContainerClassName="gap-4 px-4"
        contentContainerStyle={{ paddingBottom: insets.bottom + 16, paddingTop: insets.top + 32 }}
      >
        <View className="flex-row items-center justify-between">
          <View className="flex-1 gap-1">
            <PixelText variant="title">DISCOVER</PixelText>
            <PixelText variant="small">Live rooms near you</PixelText>
          </View>
          <PixelButton accessibilityLabel="Create a room" icon="plus" onPress={create} variant="secondary" />
        </View>

        {note ? <PixelToast text={note} title="SOON" /> : null}

        <DiscoverMap
          fix={fix ?? null}
          insideIds={insideIds}
          nearest={picked?.nearest ?? null}
          onSelect={setSelectedId}
          rooms={list}
        />

        {loc.status === 'asking' ? <PixelText variant="small">Finding you…</PixelText> : null}
        {loc.status === 'denied' ? (
          <View className="gap-2">
            <PixelText variant="small">
              Allow location to see which rooms you are inside and how far they are.
            </PixelText>
            <PixelButton label="ALLOW LOCATION" onPress={() => void Linking.openSettings()} variant="secondary" />
          </View>
        ) : null}
        {loc.status === 'error' ? (
          <View className="gap-2">
            <PixelText variant="small">Could not get a location fix.</PixelText>
            <PixelButton label="RETRY" onPress={loc.refresh} variant="secondary" />
          </View>
        ) : null}

        {rooms.isError ? (
          <View className="gap-2">
            <PixelToast text={(rooms.error as ApiError).message} title="CAN'T LOAD ROOMS" tone="danger" />
            <PixelButton label="RETRY" onPress={() => void rooms.refetch()} variant="secondary" />
          </View>
        ) : null}

        {rooms.isSuccess && list.length === 0 ? (
          <View className="gap-3">
            <TaliSays text="No live rooms nearby yet. Start one." />
            <PixelButton label="CREATE A ROOM" onPress={create} />
          </View>
        ) : null}

        {insideIds.size > 1 ? (
          <PixelText variant="label">{`You are inside ${insideIds.size} rooms. Pick one.`}</PixelText>
        ) : null}

        {rows.map(({ distanceM: distance, room }) => {
          const inside = insideIds.has(room.id)
          return (
            <PixelPanel edge={room.id === selectedId ? PX.amber : undefined} key={room.id}>
              <View className="gap-2 p-3">
                <PixelText variant="title">{room.name}</PixelText>
                {distance !== null ? <PixelText variant="small">{formatDistance(distance)}</PixelText> : null}
                <View className="flex-row gap-2">
                  <PixelChip label={`${room.memberCount} IN`} />
                  {inside ? <PixelChip label="INSIDE" tone="green" /> : null}
                </View>
                <PixelButton
                  accessibilityLabel={`${inside ? 'Join' : 'Watch'} ${room.name}`}
                  label={inside ? 'JOIN' : 'WATCH'}
                  onPress={join}
                  variant={inside ? 'primary' : 'ghost'}
                />
              </View>
            </PixelPanel>
          )
        })}
      </ScrollView>
    </NightSky>
  )
}
