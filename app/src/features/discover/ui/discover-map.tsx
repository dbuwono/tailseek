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
import { distanceM, type LatLng, type PublicRoom, type RoomTopToken } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Animated, StyleSheet, View } from 'react-native'

import { circlePolygon } from '@/features/discover/util/circle-polygon'
import { lightStyle, MAP } from '@/features/discover/util/light-style'
import { toBbox, type Bbox } from '@/features/discover/util/map-bbox'
import { useLoop } from '@/features/pixel/data-access/use-loop'
import { useReduceMotion } from '@/features/pixel/data-access/use-reduce-motion'
import { TsRoomPoster } from '@/features/ui/ui/ts-room-poster'
import { TS_SPRING } from '@/features/ui/ui/ts-press-scale'
import { TsText } from '@/features/ui/ui/ts-text'
import { TsTokenCoin } from '@/features/ui/ui/ts-token-logo'
import { TS } from '@/features/ui/util/ts-colors'
import { tokenTint } from '@/features/ui/util/token-look'

const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron'
/** The view around you: about 1.5 km each way. */
const NEAR_M = 1500
/** A selected room joins the view only when it is this close. */
const FAR_M = 5000
export const M_PER_DEG = 111_320
const HALO = 32
/** Room space around a pin, so its coin, glow and pulse are not cut at the marker's edge. */
const PIN_PAD = 20
const TILE = 52
const BBOX_DEBOUNCE_MS = 300

type Props = {
  /** Screen space the overlays use, so the fit lands in the clear middle. */
  padding: { bottom: number; top: number }
  fix: LatLng | null
  /** The token filter: rooms with it on top glow in its tint, the others fade. */
  focus: Pick<RoomTopToken, 'mint' | 'symbol'> | null
  insideIds: Set<string>
  /** Bumps each time the user taps recenter. */
  recenter: number
  /** Keep the default world view hidden until the first location fix. */
  waitForFix: boolean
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
}

async function fetchStyle(): Promise<StyleSpecification> {
  const res = await fetch(STYLE_URL)
  if (!res.ok) throw new Error(`style ${res.status}`)
  return lightStyle((await res.json()) as StyleSpecification)
}

/** The light map style, fetched once for the whole app; the Discover map and the Create mini map share it. */
export function useMapStyle() {
  return useQuery({ queryFn: fetchStyle, queryKey: ['map-style', 'light'], retry: false, staleTime: Infinity })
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

/** Where you are: a jade dot on a white ring, with a soft halo that pulses slowly. The halo stands still when Reduce Motion is on. */
function MeMarker() {
  const reduce = useReduceMotion()
  const t = useLoop(2400)
  return (
    <View style={{ alignItems: 'center', height: HALO * 2, justifyContent: 'center', width: HALO * 2 }}>
      <Animated.View
        style={{
          backgroundColor: TS.accent,
          borderRadius: HALO / 2,
          height: HALO,
          opacity: reduce ? 0.35 : t.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] }),
          position: 'absolute',
          transform: [{ scale: reduce ? 1.3 : t.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.9] }) }],
          width: HALO,
        }}
      />
      <View
        style={{
          alignItems: 'center',
          backgroundColor: TS.surface,
          borderRadius: 9,
          boxShadow: '0 1px 4px rgba(10,11,13,0.2)',
          height: 18,
          justifyContent: 'center',
          width: 18,
        }}
      >
        <View style={{ backgroundColor: TS.accent, borderRadius: 6, height: 12, width: 12 }} />
      </View>
    </View>
  )
}

/** One jade ring of the live pulse: it grows from the tile and fades, `offset` of a beat late. */
function PulseRing({ loop, offset }: { loop: Animated.Value; offset: number }) {
  const [phase] = useState(() => Animated.modulo(Animated.add(loop, offset), 1))
  return (
    <Animated.View
      style={{
        borderColor: TS.accent,
        borderRadius: 14,
        borderWidth: 2,
        height: TILE,
        opacity: phase.interpolate({ inputRange: [0, 1], outputRange: [0.6, 0] }),
        position: 'absolute',
        transform: [{ scale: phase.interpolate({ inputRange: [0, 1], outputRange: [1, 1.6] }) }],
        width: TILE,
      }}
    />
  )
}

/** The busiest room's live pulse: two rings half a beat apart. */
function LivePulse() {
  const loop = useLoop(2400)
  return (
    <>
      <PulseRing loop={loop} offset={0} />
      <PulseRing loop={loop} offset={0.5} />
    </>
  )
}

type PinProps = {
  busiest: boolean
  dim: boolean
  /** The filter token's tint, when this room has it on top. */
  glow: string | null
  inside: boolean
  room: PublicRoom
}

/**
 * A room on the map: its poster as a small thumbnail with a white edge (jade when you are inside), its #1 Shared Bag
 * coin, and the head count under it. The busiest room pulses unless Reduce Motion is on; the filter fades or lights it.
 */
function RoomPin({ busiest, dim, glow, inside, room }: PinProps) {
  const reduce = useReduceMotion()
  const [fade] = useState(() => new Animated.Value(dim ? 0.3 : 1))
  const [lit] = useState(() => new Animated.Value(glow ? 1 : 0))
  // The last tint stays while the glow fades out.
  const [tint, setTint] = useState(glow)
  if (glow && glow !== tint) setTint(glow)
  useEffect(() => {
    const to = (value: Animated.Value, toValue: number) =>
      reduce
        ? value.setValue(toValue)
        : Animated.spring(value, { ...TS_SPRING, toValue, useNativeDriver: true }).start()
    to(fade, dim ? 0.3 : 1)
    to(lit, glow ? 1 : 0)
  }, [dim, fade, glow, lit, reduce])
  return (
    <Animated.View style={{ alignItems: 'center', gap: 4, opacity: fade, padding: PIN_PAD, width: TILE + PIN_PAD * 2 }}>
      <View>
        {busiest && !reduce ? <LivePulse /> : null}
        {tint ? (
          <Animated.View
            style={{
              backgroundColor: tint,
              borderRadius: 14,
              boxShadow: `0 0 0 3px ${tint}8C, 0 0 16px 6px ${tint}66`,
              height: TILE,
              opacity: lit,
              position: 'absolute',
              width: TILE,
            }}
          />
        ) : null}
        <View
          style={{
            backgroundColor: TS.surface,
            borderColor: inside ? TS.accent : TS.surface,
            borderRadius: 14,
            borderWidth: 2,
            boxShadow: '0 2px 8px rgba(10,11,13,0.2)',
          }}
        >
          <TsRoomPoster name={room.name} roomId={room.id} size={48} />
        </View>
        {room.topToken ? (
          <View style={{ position: 'absolute', right: -8, top: -8 }}>
            <TsTokenCoin size={22} symbol={room.topToken.symbol} uri={room.topToken.imageUrl} />
          </View>
        ) : null}
      </View>
      <View
        style={{
          backgroundColor: TS.surface,
          borderRadius: 10,
          boxShadow: '0 1px 4px rgba(10,11,13,0.16)',
          height: 20,
          justifyContent: 'center',
          paddingHorizontal: 8,
        }}
      >
        <TsText className="font-inter-semibold" style={{ fontSize: 11, lineHeight: 14 }}>
          {room.memberCount}
        </TsText>
      </View>
    </Animated.View>
  )
}

/**
 * The whole Discover screen's map: live public rooms as their real circles on a light map. With no style it is just the
 * map ground, so the overlays on top still work. The camera fits when the first fix arrives (or the first rooms,
 * with no fix), when the fix changes, when a token filter turns on or off, when the panel's height changes, and on
 * recenter, never on a poll. A popup opening centres its room in the clear
 * space above the sheet; closing does not move the camera. The ground hides the default world view until a fix arrives.
 * Without a fix or rooms, `getBounds` loads rooms for the default view. Android can send a map press after a marker
 * press, so it is ignored for 400 ms. The user marker stays above room pins. The popup and Explore carry the same data.
 */
export function DiscoverMap({
  fix,
  focus,
  insideIds,
  onBoundsChange,
  onClose,
  onFailed,
  onSelect,
  openId,
  padding,
  recenter,
  rooms,
  selected,
  sheetHeight,
  waitForFix,
}: Props) {
  const style = useMapStyle()
  const [failed, setFailed] = useState(false)
  const camera = useRef<CameraRef>(null)
  const map = useRef<MapRef>(null)
  const selectedAt = useRef(0)
  const select = (id: string) => {
    selectedAt.current = Date.now()
    onSelect(id)
  }
  const [loaded, setLoaded] = useState(false)

  const [placed, setPlaced] = useState(false)
  const firstFit = useRef(true)
  const reduce = useReduceMotion()
  const [cover] = useState(() => new Animated.Value(1))
  useEffect(() => {
    if (placed) Animated.timing(cover, { duration: reduce ? 0 : 240, toValue: 0, useNativeDriver: true }).start()
  }, [placed, cover, reduce])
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
        properties: {
          dim: !!focus && room.topToken?.mint !== focus.mint,
          id: room.id,
          inside: insideIds.has(room.id),
        },
        type: 'Feature',
      })),
      type: 'FeatureCollection',
    }),
    [focus, rooms, insideIds],
  )
  const busiestId = rooms.reduce<PublicRoom | null>(
    (top, room) => (room.memberCount > (top?.memberCount ?? 0) ? room : top),
    null,
  )?.id
  const tint = focus ? tokenTint(focus.symbol) : null

  const focusRooms = focus ? rooms.filter((room) => room.topToken?.mint === focus.mint) : []
  // A token filter fits its rooms, so every highlighted pin shows above the panel.
  const bounds = focusRooms.length > 0 ? viewBounds(null, null, focusRooms) : viewBounds(fix, selected, rooms)
  const latest = useRef({ bounds, rooms, sheetHeight, top: padding.top })
  useEffect(() => {
    latest.current = { bounds, rooms, sheetHeight, top: padding.top }
  })
  const fitKey = [
    fix ? `${fix.lat},${fix.lng}` : rooms.length > 0 ? 'rooms' : '',
    focusRooms.length > 0 ? focus?.mint : '',
  ].join('|')
  useEffect(() => {
    if (!ready || !loaded || !latest.current.bounds) return
    // Avoid animating from the default world view.
    camera.current?.fitBounds(latest.current.bounds, {
      duration: firstFit.current ? 0 : 600,
      padding: { bottom: padding.bottom, left: 32, right: 32, top: padding.top },
    })
    firstFit.current = false
    setPlaced(true)
  }, [ready, loaded, fitKey, recenter, padding.bottom, padding.top])

  // Load rooms for the default view when no fix or room bounds exist.
  useEffect(() => {
    if (!loaded || waitForFix || latest.current.bounds) return
    firstFit.current = false
    setPlaced(true)
    void map.current?.getBounds().then(regionChanged)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `regionChanged` is new on every render
  }, [loaded, waitForFix])

  useEffect(() => {
    const { rooms: current, sheetHeight: bottom, top } = latest.current
    const room = current.find((r) => r.id === openId)
    if (!room || !loaded) return
    camera.current?.easeTo({
      center: [room.lng, room.lat],
      duration: 400,
      padding: { bottom, left: 32, right: 32, top },
    })
  }, [openId, loaded])

  if (!ready) return <View style={{ backgroundColor: MAP.ground, flex: 1 }} />

  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flex: 1 }}>
      {/* A SurfaceView makes Android cut a transparent-region hint out of the whole window. React Native lays views
          out without refreshing it, so the other tabs went black under the gesture bar. A TextureView sets no hint. */}
      <MapView
        androidView="texture"
        attribution={false}
        compass={false}
        logo={false}
        mapStyle={style.data}
        ref={map}
        onPress={() => {
          if (Date.now() - selectedAt.current > 400) onClose()
        }}
        onDidFailLoadingMap={() => setFailed(true)}
        onDidFinishLoadingMap={() => setLoaded(true)}
        onRegionDidChange={(e) => regionChanged(e.nativeEvent.bounds)}
        style={{ flex: 1 }}
        tintColor={TS.accent}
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
              'fill-color': TS.accent,
              'fill-opacity': ['case', ['get', 'dim'], 0.05, ['get', 'inside'], 0.22, 0.12],
            }}
            type="fill"
          />
          <Layer
            id="room-line"
            paint={{
              'line-color': TS.accent,
              'line-opacity': ['case', ['get', 'dim'], 0.3, 1],
              'line-width': ['case', ['get', 'inside'], 2, 1.5],
            }}
            type="line"
          />
        </GeoJSONSource>
        {rooms.map((room) => (
          <Marker id={`room-${room.id}`} key={room.id} lngLat={[room.lng, room.lat]} onPress={() => select(room.id)}>
            <RoomPin
              busiest={room.id === busiestId}
              dim={!!focus && room.topToken?.mint !== focus.mint}
              glow={focus && room.topToken?.mint === focus.mint ? tint : null}
              inside={insideIds.has(room.id)}
              room={room}
            />
          </Marker>
        ))}
        {fix ? (
          <Marker
            id="me"
            lngLat={[fix.lng, fix.lat]}
            onPress={() => {
              const id = rooms.find((r) => insideIds.has(r.id))?.id
              if (id) select(id)
            }}
            style={{ zIndex: 1 }}
          >
            <MeMarker />
          </Marker>
        ) : null}
      </MapView>
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: MAP.ground, opacity: cover }]}
      />
    </View>
  )
}
