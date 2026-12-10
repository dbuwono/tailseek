import { Camera, type CameraRef, Map as MapView } from '@maplibre/maplibre-react-native'
import type { LatLng } from '@tailseek/sdk'
import { useEffect, useRef, useState } from 'react'
import { Animated, StyleSheet, View } from 'react-native'

import { M_PER_DEG, useMapStyle } from '@/features/discover/ui/discover-map'
import { MAP } from '@/features/discover/util/light-style'
import { useReduceMotion } from '@/features/pixel/data-access/use-reduce-motion'
import { TS } from '@/features/ui/util/ts-colors'

const HEIGHT = 220
/** The circle is drawn this wide, and the camera fits the real radius into the same width. */
const CIRCLE = 144
const PAD = (HEIGHT - CIRCLE) / 2

/** The box whose height is the circle's diameter: the box is wider than tall, so the height sets the zoom. */
function circleBounds({ lat, lng }: LatLng, radiusM: number): [number, number, number, number] {
  const dLat = radiusM / M_PER_DEG
  const dLng = dLat / Math.max(Math.cos((lat * Math.PI) / 180), 0.01)
  return [lng - dLng, lat - dLat, lng + dLng, lat + dLat]
}

/**
 * The mini map of the Create screen: the room's circle around where you stand. The circle and the dot are plain views
 * in the middle of the box, always the same size; the map under them zooms so that the real radius fills the circle.
 * So with no fix, no style or a map that failed, the circle still shows on the plain map ground. The map starts at the
 * circle and fades in once its street tiles are drawn, so the ground is the placeholder. The map takes no touches.
 * Hidden from screen readers: the radius label above it says the same.
 */
export function RadiusMap({ fix, radiusM }: { fix: LatLng | null; radiusM: number }) {
  const style = useMapStyle()
  const camera = useRef<CameraRef>(null)
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)
  const [drawn, setDrawn] = useState(false)
  const reduce = useReduceMotion()
  const [shown] = useState(() => new Animated.Value(0))
  useEffect(() => {
    if (drawn) Animated.timing(shown, { duration: reduce ? 0 : 240, toValue: 1, useNativeDriver: true }).start()
  }, [drawn, reduce, shown])
  const lat = fix?.lat
  const lng = fix?.lng

  useEffect(() => {
    if (!loaded || lat === undefined || lng === undefined) return
    camera.current?.fitBounds(circleBounds({ lat, lng }, radiusM), {
      duration: 400,
      padding: { bottom: PAD, left: 0, right: 0, top: PAD },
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
        <Animated.View style={{ flex: 1, opacity: shown }}>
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
            onDidFinishRenderingMapFully={() => setDrawn(true)}
            style={{ flex: 1 }}
            touchPitch={false}
            touchRotate={false}
            touchZoom={false}
          >
            <Camera
              initialViewState={{
                bounds: circleBounds(fix, radiusM),
                padding: { bottom: PAD, left: 0, right: 0, top: PAD },
              }}
              ref={camera}
            />
          </MapView>
        </Animated.View>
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
