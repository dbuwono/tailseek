import { Camera, type CameraRef, Map as MapView } from '@maplibre/maplibre-react-native'
import type { LatLng } from '@tailseek/sdk'
import { useEffect, useRef, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { M_PER_DEG, useMapStyle } from '@/features/discover/ui/discover-map'
import { MAP } from '@/features/discover/util/light-style'
import { TS } from '@/features/ui/util/ts-colors'

const HEIGHT = 220
/** The circle is drawn this wide, and the camera fits the real radius into the same width. */
const CIRCLE = 144

/**
 * The mini map of the Create screen: the room's circle around where you stand. The circle and the dot are plain views
 * in the middle of the box, always the same size; the map under them zooms so that the real radius fills the circle.
 * So with no fix, no style or a map that failed, the circle still shows on the plain map ground. The map takes no
 * touches. Hidden from screen readers: the radius label above it says the same.
 */
export function RadiusMap({ fix, radiusM }: { fix: LatLng | null; radiusM: number }) {
  const style = useMapStyle()
  const camera = useRef<CameraRef>(null)
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)
  const lat = fix?.lat
  const lng = fix?.lng

  useEffect(() => {
    if (!loaded || lat === undefined || lng === undefined) return
    const dLat = radiusM / M_PER_DEG
    const dLng = dLat / Math.max(Math.cos((lat * Math.PI) / 180), 0.01)
    const pad = (HEIGHT - CIRCLE) / 2
    // The box is wider than tall, so the height sets the zoom: the circle's diameter lands on CIRCLE dp.
    camera.current?.fitBounds([lng - dLng, lat - dLat, lng + dLng, lat + dLat], {
      duration: 400,
      padding: { bottom: pad, left: 0, right: 0, top: pad },
    })
  }, [loaded, lat, lng, radiusM])

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        backgroundColor: MAP.ground,
        borderColor: TS.line,
        borderRadius: 16,
        borderWidth: 1,
        height: HEIGHT,
        overflow: 'hidden',
      }}
    >
      {style.data && fix && !failed ? (
        <MapView
          androidView="texture" // see DiscoverMap: a SurfaceView leaves a stale transparent hole in the window
          attribution={false}
          compass={false}
          doubleTapHoldZoom={false}
          doubleTapZoom={false}
          dragPan={false}
          logo={false}
          mapStyle={style.data}
          onDidFailLoadingMap={() => setFailed(true)}
          onDidFinishLoadingMap={() => setLoaded(true)}
          style={{ flex: 1 }}
          touchPitch={false}
          touchRotate={false}
          touchZoom={false}
        >
          <Camera ref={camera} />
        </MapView>
      ) : null}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
        <View
          style={{
            alignItems: 'center',
            backgroundColor: 'rgba(11,122,101,0.14)',
            borderColor: TS.accent,
            borderRadius: CIRCLE / 2,
            borderWidth: 1.5,
            height: CIRCLE,
            justifyContent: 'center',
            width: CIRCLE,
          }}
        >
          <View
            style={{
              alignItems: 'center',
              backgroundColor: TS.surface,
              borderRadius: 9,
              height: 18,
              justifyContent: 'center',
              width: 18,
            }}
          >
            <View style={{ backgroundColor: TS.accent, borderRadius: 6, height: 12, width: 12 }} />
          </View>
        </View>
      </View>
    </View>
  )
}
