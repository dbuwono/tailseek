import { Camera, GeoJSONSource, Layer, Map as MapView, Marker } from '@maplibre/maplibre-react-native'
import type { StyleSpecification } from '@maplibre/maplibre-gl-style-spec'
import type { LatLng, PublicRoom } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { View } from 'react-native'

import { circlePolygon } from '@/features/discover/util/circle-polygon'
import { nightStyle } from '@/features/discover/util/night-style'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { TaliSays } from '@/features/pixel/ui/pixel-toast'
import { PX } from '@/features/pixel/util/pixel-colors'

const STYLE_URL = 'https://tiles.openfreemap.org/styles/dark'
const MAP_HEIGHT = 300
/** About 500 m in degrees: a lone fix gets a 1 km view, and a pair of points never sits on the frame edge. */
const MIN_PAD_DEG = 0.005

type Props = {
  fix: LatLng | null
  insideIds: Set<string>
  nearest: PublicRoom | null
  onSelect: (roomId: string) => void
  rooms: PublicRoom[]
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

/** [west, south, east, north] around the points, or null with no points (then the camera keeps its world view). */
function boundsOf(points: LatLng[]): [number, number, number, number] | null {
  if (points.length === 0) return null
  const lats = points.map((p) => p.lat)
  const lngs = points.map((p) => p.lng)
  return [
    Math.min(...lngs) - MIN_PAD_DEG,
    Math.min(...lats) - MIN_PAD_DEG,
    Math.max(...lngs) + MIN_PAD_DEG,
    Math.max(...lats) + MIN_PAD_DEG,
  ]
}

/** Live public rooms as their real circles on a night map. The screen's list never depends on this. */
export function DiscoverMap({ fix, insideIds, nearest, onSelect, rooms }: Props) {
  const style = useQuery({ queryFn: fetchStyle, queryKey: ['map-style'], retry: false, staleTime: Infinity })
  const [failed, setFailed] = useState(false)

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

  // Fit the user and the nearest room; with no fix, all rooms; with neither, the style's own world view.
  const bounds = useMemo(() => boundsOf(fix ? [fix, ...(nearest ? [nearest] : [])] : rooms), [fix, nearest, rooms])

  if (!style.data || failed) {
    return (
      <PixelPanel>
        <View className="items-center justify-center p-3" style={{ height: MAP_HEIGHT }}>
          <TaliSays text={style.isError || failed ? 'The map is offline. The list still works.' : 'Loading the map…'} />
        </View>
      </PixelPanel>
    )
  }

  const font = styleFont(style.data)
  return (
    <PixelPanel>
      <View style={{ height: MAP_HEIGHT, overflow: 'hidden' }}>
        <MapView
          attribution
          compass={false}
          logo={false}
          mapStyle={style.data}
          onDidFailLoadingMap={() => setFailed(true)}
          style={{ flex: 1 }}
          touchPitch={false}
          touchRotate={false}
        >
          <Camera bounds={bounds ?? undefined} padding={{ bottom: 24, left: 24, right: 24, top: 24 }} />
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
              <View
                style={{ backgroundColor: PX.amber, borderColor: PX.cream, borderWidth: 2, height: 12, width: 12 }}
              />
            </Marker>
          ) : null}
        </MapView>
      </View>
    </PixelPanel>
  )
}
