import {
  Camera,
  type CameraRef,
  GeoJSONSource,
  Layer,
  Map as MapView,
  Marker,
  type StyleSpecification,
} from '@maplibre/maplibre-react-native'
import { distanceM, type LatLng, type PublicRoom } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Animated, View } from 'react-native'

import { PixelAvatar } from '@/features/discover/ui/pixel-avatar'
import { circlePolygon } from '@/features/discover/util/circle-polygon'
import { nightStyle } from '@/features/discover/util/night-style'
import { useReduceMotion } from '@/features/pixel/data-access/use-reduce-motion'
import { PX } from '@/features/pixel/util/pixel-colors'

const STYLE_URL = 'https://tiles.openfreemap.org/styles/dark'
/** The view around you: about 1.5 km each way. */
const NEAR_M = 1500
/** A selected room joins the view only when it is this close. */
const FAR_M = 5000
const M_PER_DEG = 111_320
const AVATAR = 44

type Props = {
  /** Where the map's attribution "i" sits, so the overlays never cover it. */
  attributionTop: number
  /** Screen space the overlays use, so the fit lands in the clear middle. */
  padding: { bottom: number; top: number }
  fix: LatLng | null
  insideIds: Set<string>
  /** Bumps each time the user taps recenter. */
  recenter: number
  rooms: PublicRoom[]
  selected: PublicRoom | null
  onFailed: (failed: boolean) => void
  onSelect: (roomId: string) => void
  seed: string
}

async function fetchStyle(): Promise<StyleSpecification> {
  const res = await fetch(STYLE_URL)
  if (!res.ok) throw new Error(`style ${res.status}`)
  return nightStyle((await res.json()) as StyleSpecification)
}

/** The text font stack the style itself uses, so the head counts need no glyph server of ours. */
function styleFont(style: StyleSpecification): string[] {
  for (const layer of style.layers) {
    const font = (layer.layout as Record<string, unknown> | undefined)?.['text-font']
    if (Array.isArray(font) && typeof font[0] === 'string') return font as string[]
  }
  return ['Noto Sans Regular']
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
      <View style={{ filter: `drop-shadow(0 0 8px ${PX.amber})` }}>
        <PixelAvatar seed={seed} size={AVATAR} />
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
  onFailed,
  onSelect,
  padding,
  recenter,
  rooms,
  seed,
  selected,
}: Props) {
  const style = useQuery({ queryFn: fetchStyle, queryKey: ['map-style'], retry: false, staleTime: Infinity })
  const [failed, setFailed] = useState(false)
  const camera = useRef<CameraRef>(null)
  const [loaded, setLoaded] = useState(false)
  const ready = !!style.data && !failed
  const offline = style.isError || failed
  useEffect(() => onFailed(offline), [offline, onFailed])

  const data = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      features: rooms.map((room) => ({
        geometry: circlePolygon(room, room.radiusM),
        properties: { id: room.id, inside: insideIds.has(room.id), label: `${room.memberCount} IN` },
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

  if (!ready) return <View style={{ backgroundColor: PX.night, flex: 1 }} />

  const font = styleFont(style.data!)
  return (
    // ponytail: hidden from TalkBack on purpose; the room card and the Explore page carry the same data.
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flex: 1 }}>
      <MapView
        attribution
        attributionPosition={{ right: 12, top: attributionTop }}
        compass={false}
        logo={false}
        mapStyle={style.data}
        onDidFailLoadingMap={() => setFailed(true)}
        onDidFinishLoadingMap={() => setLoaded(true)}
        style={{ flex: 1 }}
        tintColor={PX.cream}
        touchPitch={false}
        touchRotate={false}
      >
        <Camera ref={camera} />
        <GeoJSONSource
          data={data}
          onPress={(e) => {
            const id = e.nativeEvent.features[0]?.properties?.id
            if (typeof id === 'string') onSelect(id)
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
          <Layer
            id="room-count"
            layout={{
              'text-allow-overlap': true,
              'text-field': ['get', 'label'],
              'text-font': font,
              'text-size': 13,
            }}
            paint={{ 'text-color': PX.cream, 'text-halo-color': PX.ink, 'text-halo-width': 2 }}
            type="symbol"
          />
        </GeoJSONSource>
        {fix ? (
          <Marker id="me" lngLat={[fix.lng, fix.lat]}>
            <MeMarker seed={seed} />
          </Marker>
        ) : null}
      </MapView>
    </View>
  )
}
