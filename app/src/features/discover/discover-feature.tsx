import { useRouter } from 'expo-router'
import { useEffect, useState, type ReactNode } from 'react'
import { Linking, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import type { ApiError } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'
import { useLocationFix } from '@/features/discover/data-access/use-location-fix'
import { usePublicRooms, usePublishFix } from '@/features/discover/data-access/use-public-rooms'
import { DiscoverMap } from '@/features/discover/ui/discover-map'
import { formatDistance } from '@/features/discover/util/format-distance'
import { pickRoom } from '@/features/discover/util/pick-room'
import { NightSky } from '@/features/pixel/ui/night-sky'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelChip } from '@/features/pixel/ui/pixel-chip'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PixelToast } from '@/features/pixel/ui/pixel-toast'
import { PX } from '@/features/pixel/util/pixel-colors'

const NOTE_MS = 3000
const NEARBY_M = 5000
/** The tab bar is a sibling below the screen (not an overlay), so overlays only need a small margin from the bottom. */
const EDGE = 12
const TOP_BAR = 44
/** Room under the top bar for the map's "i" button, then the state overlays. */
const ATTRIBUTION_GAP = EDGE + TOP_BAR + 8
const STATE_GAP = ATTRIBUTION_GAP + 40
/** The bottom stack (recenter, card, explore button) is about 250 dp; the map fit keeps clear of it. */
const BOTTOM_STACK = 260

function Glass({ children }: { children: ReactNode }) {
  return <PixelPanel fill={`${PX.panel}E6`}>{children}</PixelPanel>
}

/** The Discover tab: the map is the screen. Overlays carry the live count, the selected room and the way to Explore. */
export function DiscoverFeature() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { session } = useSession()
  const loc = useLocationFix()
  const rooms = usePublicRooms()
  const [note, setNote] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [recenter, setRecenter] = useState(0)
  const [mapOffline, setMapOffline] = useState(false)

  const { fix, accuracyM } = loc
  usePublishFix(fix, accuracyM)
  const list = rooms.data?.rooms ?? []
  const picked = fix ? pickRoom(list, fix, accuracyM ?? 0) : null
  const insideIds = new Set(picked?.inside.map((r) => r.id))
  const distances = new Map(picked?.ranked.map((r) => [r.room.id, r.distanceM]))

  // Selected: your tap, else the nearest room you are inside, else the nearest room (the fullest with no fix).
  const insideNearest = picked?.ranked.find((r) => insideIds.has(r.room.id))?.room
  const fullest = [...list].sort((a, b) => b.memberCount - a.memberCount)[0]
  const selected = list.find((r) => r.id === selectedId) ?? insideNearest ?? picked?.nearest ?? fullest ?? null
  const selectedInside = !!selected && insideIds.has(selected.id)
  const selectedDistance = selected ? distances.get(selected.id) : undefined
  const nearby = picked ? picked.ranked.filter((r) => r.distanceM <= NEARBY_M).length : list.length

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
      <View style={StyleSheet.absoluteFill}>
        <DiscoverMap
          attributionTop={insets.top + ATTRIBUTION_GAP}
          fix={fix ?? null}
          insideIds={insideIds}
          onFailed={setMapOffline}
          onSelect={setSelectedId}
          padding={{ bottom: BOTTOM_STACK, top: insets.top + STATE_GAP }}
          recenter={recenter}
          rooms={list}
          seed={session?.address ?? 'me'}
          selected={selected}
        />
      </View>

      <View
        pointerEvents="box-none"
        style={{ gap: 8, left: EDGE, position: 'absolute', right: EDGE, top: insets.top + EDGE }}
      >
        <View style={{ alignItems: 'center', flexDirection: 'row', height: TOP_BAR, justifyContent: 'space-between' }}>
          <Glass>
            <View
              accessibilityRole="header"
              className="flex-row items-center gap-2 px-3"
              style={{ height: TOP_BAR - 6 }}
            >
              <View style={{ backgroundColor: PX.magenta, height: 8, width: 8 }} />
              <PixelText variant="label">{fix ? `${nearby} LIVE NEARBY` : `${nearby} LIVE`}</PixelText>
            </View>
          </Glass>
          <PixelButton accessibilityLabel="Create a room" icon="plus" onPress={create} variant="secondary" />
        </View>
        {note ? <PixelToast text={note} title="SOON" /> : null}
      </View>

      <View
        pointerEvents="box-none"
        style={{ gap: 8, left: EDGE, position: 'absolute', right: EDGE, top: insets.top + STATE_GAP }}
      >
        {loc.status === 'asking' ? (
          <Glass>
            <PixelText className="px-3 py-2" variant="small">
              Finding you…
            </PixelText>
          </Glass>
        ) : null}
        {loc.status === 'denied' ? (
          <Glass>
            <View className="gap-2 p-3">
              <PixelText variant="small">
                Allow location to see which rooms you are inside and how far they are.
              </PixelText>
              <PixelButton label="ALLOW LOCATION" onPress={() => void Linking.openSettings()} variant="secondary" />
            </View>
          </Glass>
        ) : null}
        {loc.status === 'error' ? (
          <Glass>
            <View className="gap-2 p-3">
              <PixelText variant="small">Could not get a location fix.</PixelText>
              <PixelButton label="RETRY" onPress={loc.refresh} variant="secondary" />
            </View>
          </Glass>
        ) : null}
        {mapOffline ? (
          <Glass>
            <PixelText className="px-3 py-2" variant="small">
              Map offline · Explore still works
            </PixelText>
          </Glass>
        ) : null}
      </View>

      <View pointerEvents="box-none" style={{ bottom: EDGE, gap: 8, left: EDGE, position: 'absolute', right: EDGE }}>
        {fix ? (
          <View style={{ alignItems: 'flex-end' }}>
            <PixelButton
              accessibilityLabel="Recenter"
              icon="radar"
              onPress={() => setRecenter((n) => n + 1)}
              variant="secondary"
            />
          </View>
        ) : null}
        <Glass>
          <View className="gap-2 p-3">
            {selected ? (
              <>
                <PixelText numberOfLines={1} variant="title">
                  {selected.name}
                </PixelText>
                <PixelText variant="small">
                  {selectedInside
                    ? "YOU'RE INSIDE"
                    : selectedDistance !== undefined
                      ? formatDistance(selectedDistance)
                      : 'Location off, distance unknown'}
                </PixelText>
                <View className="flex-row gap-2">
                  <PixelChip label={`${selected.memberCount} IN`} />
                  <PixelChip label="LIVE" tone="coral" />
                </View>
                {insideIds.size > 1 ? (
                  <PixelText variant="label">{`You're inside ${insideIds.size} rooms · tap a circle to pick`}</PixelText>
                ) : null}
                <PixelButton
                  accessibilityLabel={`${selectedInside ? 'Join' : 'Watch'} ${selected.name}`}
                  label={selectedInside ? 'JOIN' : 'WATCH'}
                  onPress={join}
                  variant={selectedInside ? 'primary' : 'secondary'}
                />
              </>
            ) : rooms.isError ? (
              <>
                <PixelText variant="small">{`Can't load rooms: ${(rooms.error as ApiError).message}`}</PixelText>
                <PixelButton label="RETRY" onPress={() => void rooms.refetch()} variant="secondary" />
              </>
            ) : rooms.isSuccess ? (
              <>
                <PixelText variant="title">No live rooms here yet.</PixelText>
                <PixelButton label="START ONE" onPress={create} />
              </>
            ) : (
              <PixelText variant="small">Looking for live rooms…</PixelText>
            )}
          </View>
        </Glass>
        <PixelButton label="EXPLORE ALL ROOMS →" onPress={() => router.push('/explore')} variant="ghost" />
      </View>
    </NightSky>
  )
}
