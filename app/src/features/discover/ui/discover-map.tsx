import {
  Camera,
  type CameraRef,
  GeoJSONSource,
  Layer,
  Map as MapView,
  type MapRef,
  Marker,
  type StyleSpecification,
} from '@maplibre/maplibre-react-native'
import { distanceM, type LatLng, type PublicRoom } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Animated, View } from 'react-native'

import { PixelAvatar } from '@/features/discover/ui/pixel-avatar'
import { circlePolygon } from '@/features/discover/util/circle-polygon'
import { toBbox, type Bbox } from '@/features/discover/util/map-bbox'
import { nightStyle } from '@/features/discover/util/night-style'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { useReduceMotion } from '@/features/pixel/data-access/use-reduce-motion'
import { PX } from '@/features/pixel/util/pixel-colors'

const STYLE_URL = 'https://tiles.openfreemap.org/styles/dark'
/** The view around you: about 1.5 km each way. */
const NEAR_M = 1500
/** A selected room joins the view only when it is this close. */
const FAR_M = 5000
const M_PER_DEG = 111_320
const AVATAR = 44
const BBOX_DEBOUNCE_MS = 300

type Props = {
  /** Where the map's attribution "i" sits, so the overlays never cover it. */
  attributionTop: number
  /** Screen space the overlays use, so the fit lands in the clear middle. */
  padding: { bottom: number; top: number }
  fix: LatLng | null
  insideIds: Set<string>
  /** Bumps each time the user taps recenter. */
  recenter: number
  /** The visible map area, 300 ms after the view stops moving; the first one comes from the first camera fit. */
  onBoundsChange: (bbox: Bbox) => void
  /** The rooms inside the visible area. */
  rooms: PublicRoom[]
  selected: PublicRoom | null
  onFailed: (failed: boolean) => void
  onClose: () => void
  onSelect: (roomId: string) => void
  /** The room whose popup is open; the camera eases to it, above the sheet. */
  openId: string | null
  sheetHeight: number
  seed: string
}

async function fetchStyle(): Promise<StyleSpecification> {
  const res = await fetch(STYLE_URL)
  if (!res.ok) throw new Error(`style ${res.status}`)
  return nightStyle((await res.json()) as StyleSpecification)
}

/** [west, south, east, north]: 1.5 km around the fix, widened to the selected room when it is within 5 km; with no fix, around all rooms. */
function viewBounds(fix: LatLng | null, selected: PublicRoom | null, rooms: PublicRoom[]) {
  const points: LatLng[] = fix ? [fix] : rooms
  if (points.length === 0) return null
  const dLat = (fix ? NEAR_M : 500) / M_PER_DEG
  const dLng = dLat / Math.max(Math.cos(((fix ?? points[0]).lat * Math.PI) / 180), 0.01)
  const all = fix && selected && distanceM(fix, selected) <= FAR_M ? [fix, selected] : points
  const lats = all.map((p) => p.lat)
  const lngs = all.map((p) => p.lng)
  return [Math.min(...lngs) - dLng, Math.min(...lats) - dLat, Math.max(...lngs) + dLng, Math.max(...lats) + dLat] as [
    number,
    number,
    number,
    number,
  ]
}

/** Your avatar with a slow pulse ring under it. The ring stands still when Reduce Motion is on. */
function MeMarker({ seed }: { seed: string }) {
  const reduce = useReduceMotion()
  const [t] = useState(() => new Animated.Value(0))
  useEffect(() => {
    if (reduce) return
    const loop = Animated.loop(Animated.timing(t, { duration: 2400, toValue: 1, useNativeDriver: true }))
    loop.start()
    return () => loop.stop()
  }, [reduce, t])
  return (
    <View style={{ alignItems: 'center', height: AVATAR * 2, justifyContent: 'center', width: AVATAR * 2 }}>
      <Animated.View
        style={{
          backgroundColor: `${PX.amber}55`,
          borderRadius: AVATAR,
          height: AVATAR,
          opacity: reduce ? 0.5 : t.interpolate({ inputRange: [0, 1], outputRange: [0.8, 0] }),
          position: 'absolute',
          transform: [{ scale: reduce ? 1.3 : t.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.9] }) }],
          width: AVATAR,
        }}
      />
      <View
        style={{
          borderColor: PX.amber,
          borderRadius: AVATAR,
          borderWidth: 2,
          filter: `drop-shadow(0 0 8px ${PX.amber})`,
          height: AVATAR + 4,
          overflow: 'hidden',
          width: AVATAR + 4,
        }}
      >
        <PixelAvatar seed={seed} size={AVATAR} />
      </View>
    </View>
  )
}

/** A dark-glass square with the head count, amber-edged (magenta when you are inside). The 44 dp box is the hit area. */
function RoomBadge({ count, inside }: { count: number; inside: boolean }) {
  const edge = inside ? PX.magenta : PX.amber
  return (
    <View style={{ alignItems: 'center', height: 44, justifyContent: 'center', width: 44 }}>
      <View
        style={{
          alignItems: 'center',
          backgroundColor: `${PX.panel}F2`,
          borderColor: edge,
          borderWidth: 3,
          boxShadow: `0 0 10px ${edge}99`,
          height: 32,
          justifyContent: 'center',
          minWidth: 32,
          paddingHorizontal: 4,
        }}
      >
        <PixelText style={{ color: PX.cream, fontSize: 12 }} variant="button">
          {count}
        </PixelText>
      </View>
    </View>
  )
}

/**
 * The whole Discover screen's map: live public rooms as their real circles on a night map. With no style it is just the
 * night background, so the overlays on top still work. The camera fits once per fix (and on recenter), never on a poll.
 */
export function DiscoverMap({
  attributionTop,
  fix,
  insideIds,
  onBoundsChange,
  onClose,
  onFailed,
  onSelect,
  openId,
  padding,
  recenter,
  rooms,
  seed,
  selected,
  sheetHeight,
}: Props) {
  const style = useQuery({ queryFn: fetchStyle, queryKey: ['map-style'], retry: false, staleTime: Infinity })
  const [failed, setFailed] = useState(false)
  const camera = useRef<CameraRef>(null)
  const map = useRef<MapRef>(null)
  const selectedAt = useRef(0)
  const select = (id: string) => {
    selectedAt.current = Date.now()
    onSelect(id)
  }
  const [loaded, setLoaded] = useState(false)
  const boundsTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(boundsTimer.current), [])
  const regionChanged = (bounds: readonly number[]) => {
    clearTimeout(boundsTimer.current)
    boundsTimer.current = setTimeout(() => {
      const bbox = toBbox(bounds)
      if (bbox) onBoundsChange(bbox)
    }, BBOX_DEBOUNCE_MS)
  }
  const ready = !!style.data && !failed
  const offline = style.isError || failed
  useEffect(() => onFailed(offline), [offline, onFailed])

  const data = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      features: rooms.map((room) => ({
        geometry: circlePolygon(room, room.radiusM),
        properties: { id: room.id, inside: insideIds.has(room.id) },
        type: 'Feature',
      })),
      type: 'FeatureCollection',
    }),
    [rooms, insideIds],
  )

  // Fit when the first fix arrives (or the first rooms, with no fix), when the fix changes, and on recenter. Not on a poll.
  const bounds = viewBounds(fix, selected, rooms)
  const latest = useRef(bounds)
  useEffect(() => {
    latest.current = bounds
  })
  const fitKey = fix ? `${fix.lat},${fix.lng}` : rooms.length > 0 ? 'rooms' : ''
  useEffect(() => {
    if (!ready || !loaded || !latest.current) return
    camera.current?.fitBounds(latest.current, {
      duration: 600,
      padding: { bottom: padding.bottom, left: 32, right: 32, top: padding.top },
    })
  }, [ready, loaded, fitKey, recenter, padding.bottom, padding.top])

  // A popup opened: centre its room in the clear space above the sheet. Closing does not move the camera.
  useEffect(() => {
    const room = rooms.find((r) => r.id === openId)
    if (!room || !loaded) return
    camera.current?.easeTo({
      center: [room.lng, room.lat],
      duration: 400,
      padding: { bottom: sheetHeight, left: 32, right: 32, top: padding.top },
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new open (or loading) moves the camera, not a poll
  }, [openId, loaded])

  if (!ready) return <View style={{ backgroundColor: PX.night, flex: 1 }} />

  return (
    // ponytail: hidden from TalkBack on purpose; the room popup and the Explore page carry the same data.
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flex: 1 }}>
      <MapView
        attribution
        attributionPosition={{ right: 12, top: attributionTop }}
        compass={false}
        logo={false}
        mapStyle={style.data}
        ref={map}
        onPress={() => {
          // ponytail: Android fires the map press right after a marker press; ignore it for a moment
          if (Date.now() - selectedAt.current > 400) onClose()
        }}
        onDidFailLoadingMap={() => setFailed(true)}
        onDidFinishLoadingMap={() => {
          setLoaded(true)
          // The first view, so rooms load even with no fix and no rooms to fit to.
          void map.current?.getBounds().then(regionChanged)
        }}
        onRegionDidChange={(e) => regionChanged(e.nativeEvent.bounds)}
        style={{ flex: 1 }}
        tintColor={PX.cream}
        touchPitch={false}
        touchRotate={false}
      >
        <Camera ref={camera} />
        <GeoJSONSource
          data={data}
          onPress={(e) => {
            e.stopPropagation()
            const id = e.nativeEvent.features[0]?.properties?.id
            if (typeof id === 'string') select(id)
          }}
        >
          <Layer
            id="room-fill"
            paint={{
              'fill-color': ['case', ['get', 'inside'], PX.magenta, PX.amber],
              'fill-opacity': ['case', ['get', 'inside'], 0.25, 0.15],
            }}
            type="fill"
          />
          <Layer
            id="room-line"
            paint={{ 'line-color': ['case', ['get', 'inside'], PX.magenta, PX.amber], 'line-width': 2 }}
            type="line"
          />
        </GeoJSONSource>
        {rooms.map((room) => (
          <Marker id={`room-${room.id}`} key={room.id} lngLat={[room.lng, room.lat]} onPress={() => select(room.id)}>
            <RoomBadge count={room.memberCount} inside={insideIds.has(room.id)} />
          </Marker>
        ))}
        {fix ? (
          // ponytail: Marker has no zIndex; Android stacks native views by when they were added, so the key re-adds this one after the room badges whenever they change.
          <Marker
            id="me"
            key={`me-${rooms.map((r) => r.id).join()}`}
            lngLat={[fix.lng, fix.lat]}
            onPress={() => {
              const id = rooms.find((r) => insideIds.has(r.id))?.id
              if (id) select(id)
            }}
          >
            <MeMarker seed={seed} />
          </Marker>
        ) : null}
      </MapView>
    </View>
  )
}
