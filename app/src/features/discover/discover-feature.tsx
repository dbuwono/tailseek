import { useRouter } from 'expo-router'
import { useEffect, useState, type ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useSession } from '@/features/auth/data-access/session-provider'
import { useLocationFix } from '@/features/discover/data-access/use-location-fix'
import { useMapRooms, usePublishFix, useSharedFix } from '@/features/discover/data-access/use-public-rooms'
import { DiscoverMap } from '@/features/discover/ui/discover-map'
import { PRESET_SHEET_HEIGHT, PresetSheet } from '@/features/discover/ui/preset-sheet'
import { RoomSheet, SHEET_HEIGHT } from '@/features/discover/ui/room-sheet'
import type { Bbox } from '@/features/discover/util/map-bbox'
import { pickRoom } from '@/features/discover/util/pick-room'
import { NightSky } from '@/features/pixel/ui/night-sky'
import { PixelLogo } from '@/features/pixel/ui/pixel-art'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PixelToast } from '@/features/pixel/ui/pixel-toast'
import { PX } from '@/features/pixel/util/pixel-colors'

const NOTE_MS = 3000
/** The tab bar is a sibling below the screen (not an overlay), so overlays only need a small margin from the bottom. */
const EDGE = 12
const TOP_BAR = 44
/** Room under the top bar for the map's "i" button, then the state overlays. */
const ATTRIBUTION_GAP = EDGE + TOP_BAR + 8
const STATE_GAP = ATTRIBUTION_GAP + 40
/** The bottom stack (recenter, inside chip, explore button) is about 130 dp; the map fit keeps clear of it. */
const BOTTOM_STACK = 130

function Glass({ children }: { children: ReactNode }) {
  return <PixelPanel fill={`${PX.panel}E6`}>{children}</PixelPanel>
}

/** The Discover tab: the map is the screen. Overlays carry the live count, the selected room and the way to Explore. */
export function DiscoverFeature() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { session } = useSession()
  const loc = useLocationFix()
  const [bbox, setBbox] = useState<Bbox | null>(null)
  const rooms = useMapRooms(bbox)
  const [note, setNote] = useState<string | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [joining, setJoining] = useState(false)
  const [joinBusy, setJoinBusy] = useState(false)
  const [recenter, setRecenter] = useState(0)
  const [mapOffline, setMapOffline] = useState(false)

  usePublishFix(loc.fix, loc.accuracyM, loc.at)
  // The join takes a more precise fix and shares it; the map judges "inside" on whichever is newest, as the server did.
  const shared = useSharedFix()
  const live = loc.status === 'ready' ? shared : null
  const fix = live?.fix ?? loc.fix
  const accuracyM = live?.accuracyM ?? loc.accuracyM
  const list = rooms.data?.rooms ?? []
  const picked = fix ? pickRoom(list, fix, accuracyM ?? 0) : null
  const insideIds = new Set(picked?.inside.map((r) => r.id))
  const distances = new Map(picked?.ranked.map((r) => [r.room.id, r.distanceM]))

  const open = list.find((r) => r.id === openId) ?? null
  const insideRooms = picked?.ranked.filter((r) => insideIds.has(r.room.id)).map((r) => r.room) ?? []
  const insideLabel =
    insideRooms.length === 1 ? `You're inside ${insideRooms[0].name}` : `You're inside ${insideRooms.length} rooms`
  const truncated = rooms.data?.truncated === true

  useEffect(() => {
    if (!note) return
    const id = setTimeout(() => setNote(null), NOTE_MS)
    return () => clearTimeout(id)
  }, [note])

  // ponytail: a toast until watch lands, in its own task.
  // A tap that would close or switch the sheet is ignored while a join runs; a new room opens on its room sheet.
  const select = (id: string) => {
    if (joinBusy) return
    setJoining(false)
    setOpenId(id)
  }
  const close = () => {
    if (joinBusy) return
    setOpenId(null)
    setJoining(false)
  }
  const watch = () => setNote('Watching comes next.')
  const allow = loc.ask
  const noPermission = loc.status === 'needs' || loc.status === 'blocked'

  return (
    <NightSky>
      <View style={StyleSheet.absoluteFill}>
        <DiscoverMap
          attributionTop={insets.top + ATTRIBUTION_GAP}
          fix={fix ?? null}
          insideIds={insideIds}
          onBoundsChange={setBbox}
          onFailed={setMapOffline}
          onClose={close}
          onSelect={select}
          openId={openId}
          padding={{ bottom: BOTTOM_STACK, top: insets.top + STATE_GAP }}
          recenter={recenter}
          rooms={list}
          seed={session?.address ?? 'me'}
          selected={picked?.nearest ?? null}
          sheetHeight={joining ? PRESET_SHEET_HEIGHT : SHEET_HEIGHT}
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
              <PixelText variant="label">{`${list.length} LIVE HERE`}</PixelText>
            </View>
          </Glass>
          {/* The dev-client's floating button sits at the top right of debug builds; keep the buttons clear of it. */}
          <View className="flex-row gap-2" style={{ marginRight: __DEV__ ? 56 : 0 }}>
            <PixelButton
              accessibilityLabel="Create a room"
              icon="plus"
              onPress={() => router.push('/create')}
              variant="secondary"
            />
            <PixelButton
              accessibilityLabel="Scan a room QR"
              icon="qr"
              onPress={() => router.push('/scan')}
              variant="secondary"
            />
          </View>
        </View>
        {truncated ? (
          <View style={{ alignSelf: 'center' }}>
            <Glass>
              <PixelText className="px-3 py-2" variant="small">
                Zoom in to see every room
              </PixelText>
            </Glass>
          </View>
        ) : null}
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

      {noPermission && !open ? (
        <View
          pointerEvents="box-none"
          style={{
            alignItems: 'center',
            justifyContent: 'center',
            left: EDGE,
            position: 'absolute',
            right: EDGE,
            bottom: 0,
            top: 0,
          }}
        >
          <PixelPanel>
            <View className="items-center gap-3 p-5">
              <View style={{ filter: `drop-shadow(0 0 12px ${PX.magenta}99)` }}>
                <PixelLogo size={64} />
              </View>
              <PixelText accessibilityRole="header" className="text-center" variant="title">
                SEE ROOMS AROUND YOU
              </PixelText>
              <PixelText className="text-center" variant="small">
                Irbis uses your location to show how far each room is and to check that you are inside one when you
                join. It never leaves your phone.
              </PixelText>
              <PixelButton
                label={loc.status === 'blocked' ? 'OPEN SETTINGS' : 'ALLOW LOCATION'}
                onPress={allow}
                variant="primary"
              />
              {loc.status === 'blocked' ? (
                <PixelText className="text-center" variant="small">
                  Location is off for Irbis. Turn it on in Settings, then come back.
                </PixelText>
              ) : null}
            </View>
          </PixelPanel>
        </View>
      ) : null}

      {open && joining ? (
        <PresetSheet
          key={open.id}
          onBusy={setJoinBusy}
          onClose={() => setJoining(false)}
          onJoined={() => {
            setJoining(false)
            setOpenId(null)
          }}
          room={open}
        />
      ) : open ? (
        <RoomSheet
          distanceM={distances.get(open.id) ?? null}
          inside={insideIds.has(open.id)}
          key={open.id}
          onAllowLocation={allow}
          onClose={() => setOpenId(null)}
          onJoin={() => setJoining(true)}
          onWatch={watch}
          room={open}
        />
      ) : (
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
          {insideRooms.length > 0 ? (
            <Pressable
              accessibilityLabel={insideLabel}
              accessibilityRole="button"
              onPress={() => setOpenId(insideRooms[0].id)}
              style={{ alignSelf: 'flex-start' }}
            >
              <Glass>
                <View className="flex-row items-center gap-2 px-3" style={{ height: 36 }}>
                  <View style={{ backgroundColor: PX.magenta, height: 8, width: 8 }} />
                  <PixelText numberOfLines={1} variant="label">
                    {insideLabel}
                  </PixelText>
                </View>
              </Glass>
            </Pressable>
          ) : null}
          <PixelButton label="EXPLORE ALL ROOMS →" onPress={() => router.push('/explore')} variant="secondary" />
        </View>
      )}
    </NightSky>
  )
}
