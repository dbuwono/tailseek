import type { SpectateResponse } from '@tailseek/sdk'
import { CameraView, useCameraPermissions } from 'expo-camera'
import { useIsFocused, useRouter } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { Animated, AppState, Linking, StyleSheet, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Path } from 'react-native-svg'

import { API_URL, apiFetch } from '@/features/auth/data-access/api-fetch'
import { useBackOrHome } from '@/features/core/data-access/use-back-or-home'
import { PresetSheet } from '@/features/discover/ui/preset-sheet'
import { parseRoomUrl } from '@/features/discover/util/parse-room-url'
import { useLoop } from '@/features/pixel/data-access/use-loop'
import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'
import { TsButton } from '@/features/ui/ui/ts-button'
import { TsHeader } from '@/features/ui/ui/ts-header'
import { TsRoundButton } from '@/features/ui/ui/ts-round-button'
import { TsScreen } from '@/features/ui/ui/ts-screen'
import { TsState } from '@/features/ui/ui/ts-state'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapLight, tapSelection } from '@/features/ui/util/haptics'
import { TS } from '@/features/ui/util/ts-colors'

/** The side of the viewfinder window, the radius of its corners, and how long its corner brackets are. */
const FRAME = 260
const R = 28
const ARM = 22
const DIM = 'rgba(10,11,13,0.66)'
const SOFT = 'rgba(255,255,255,0.72)'

const TOAST_EVERY_MS = 2000
const NAME_WAIT_MS = 3000
const REOPEN_MS = 3000
/** How far the scan line travels up and down from the middle of the window. */
const SWEEP = FRAME / 2 - 30

/** Opens the room's name when it is public (the server tells only public rooms); a private room is "Private room". */
async function roomName(id: string) {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const found = await Promise.race([
      apiFetch<SpectateResponse>(`/rooms/${id}/public`),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('slow')), NAME_WAIT_MS)
      }),
    ])
    return found.room.name
  } catch {
    return 'Private room'
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Scans a room QR and hands the room to the preset sheet. It never joins by itself. The scanned text is not logged.
 * The first QR of a room locks the scanner, so the frames that follow cannot start a second lookup; the room whose
 * sheet was just dismissed is ignored for a moment, because the camera may still point at its QR. Back from the system
 * settings after granting the camera, it looks again. The camera view stays dark under a dimmed mask with a clear
 * window; a QR that is not a room turns the pill under the window red for two seconds. The ask for the camera is a
 * light screen.
 *
 * ponytail: the QR base is the API origin; when O2 (host and domain) lands it may differ, so give it its own setting.
 */
export function ScanFeature() {
  const onBack = useBackOrHome()
  const router = useRouter()
  const focused = useIsFocused()
  const insets = useSafeAreaInsets()
  const tabBarSpace = useTabBarSpace()
  const { height, width } = useWindowDimensions()
  const [torch, setTorch] = useState(false)
  const sweep = useLoop(2600)
  const [permission, request, refresh] = useCameraPermissions()
  const [found, setFound] = useState<{ id: string; name: string } | null>(null)
  const [joinBusy, setJoinBusy] = useState(false)
  const [note, setNote] = useState(false)
  const locked = useRef(false)
  const lastToast = useRef(0)
  const dismissed = useRef({ at: 0, id: '' })

  const granted = permission?.granted === true
  useEffect(() => {
    if (granted) return
    const sub = AppState.addEventListener('change', (next) => next === 'active' && void refresh())
    return () => sub.remove()
  }, [granted, refresh])

  useEffect(() => {
    if (!note) return
    const id = setTimeout(() => setNote(false), TOAST_EVERY_MS)
    return () => clearTimeout(id)
  }, [note])

  const onScan = ({ data }: { data: string }) => {
    if (locked.current) return
    const id = parseRoomUrl(data, API_URL)
    if (!id) {
      const now = Date.now()
      if (now - lastToast.current >= TOAST_EVERY_MS) {
        lastToast.current = now
        setNote(true)
      }
      return
    }
    if (id === dismissed.current.id && Date.now() - dismissed.current.at < REOPEN_MS) return
    locked.current = true
    void roomName(id).then((name) => setFound({ id, name }))
  }

  if (!permission?.granted) {
    const blocked = permission?.canAskAgain === false
    return (
      <TsScreen>
        <TsHeader onBack={onBack} title="Scan a room QR" />
        {permission ? (
          <TsState
            actionLabel={blocked ? 'Open settings' : 'Allow camera'}
            kind="empty"
            onAction={() => (blocked ? void Linking.openSettings() : void request())}
            text={
              blocked
                ? 'Camera is off. Turn it on in Settings. It only reads room QR codes, and nothing is saved.'
                : 'Only reads room QR codes. Nothing is saved.'
            }
            title="Camera access"
          />
        ) : null}
      </TsScreen>
    )
  }

  const x = (width - FRAME) / 2
  const y = Math.max(insets.top + 160, height * 0.45 - FRAME / 2)
  const window = `M${x + R} ${y}h${FRAME - 2 * R}a${R} ${R} 0 0 1 ${R} ${R}v${FRAME - 2 * R}a${R} ${R} 0 0 1 -${R} ${R}h-${FRAME - 2 * R}a${R} ${R} 0 0 1 -${R} -${R}v-${FRAME - 2 * R}a${R} ${R} 0 0 1 ${R} -${R}z`
  const brackets =
    `M${x} ${y + R + ARM}v-${ARM}a${R} ${R} 0 0 1 ${R} -${R}h${ARM}` +
    `M${x + FRAME - R - ARM} ${y}h${ARM}a${R} ${R} 0 0 1 ${R} ${R}v${ARM}` +
    `M${x + FRAME} ${y + FRAME - R - ARM}v${ARM}a${R} ${R} 0 0 1 -${R} ${R}h-${ARM}` +
    `M${x + R + ARM} ${y + FRAME}h-${ARM}a${R} ${R} 0 0 1 -${R} -${R}v-${ARM}`

  return (
    <View style={{ backgroundColor: TS.primary, flex: 1 }}>
      <CameraView
        active={focused}
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        enableTorch={torch}
        facing="back"
        onBarcodeScanned={onScan}
        style={StyleSheet.absoluteFill}
      />
      <Svg height={height} pointerEvents="none" style={StyleSheet.absoluteFill} width={width}>
        <Path d={`M0 0H${width}V${height}H0z${window}`} fill={DIM} fillRule="evenodd" />
        <Path d={brackets} fill="none" stroke={TS.surface} strokeLinecap="round" strokeWidth={3} />
      </Svg>
      <Animated.View
        pointerEvents="none"
        style={{
          backgroundColor: TS.accentOn,
          borderRadius: 1,
          height: 2,
          left: x + 24,
          position: 'absolute',
          top: y + FRAME / 2 - 1,
          transform: [
            { translateY: sweep.interpolate({ inputRange: [0, 0.5, 1], outputRange: [-SWEEP, SWEEP, -SWEEP] }) },
          ],
          width: FRAME - 48,
        }}
      />

      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          left: 16,
          position: 'absolute',
          right: 16,
          top: insets.top + 12,
        }}
      >
        <TsRoundButton icon="back" label="Back" onPress={onBack} tone="dark" />
        <TsRoundButton
          accessibilityRole="switch"
          accessibilityState={{ checked: torch, disabled: false }}
          color={torch ? TS.accentOn : TS.surface}
          icon="torch"
          label="Torch"
          onPress={() => {
            tapSelection()
            setTorch((on) => !on)
          }}
          tone="dark"
        />
      </View>

      <View pointerEvents="none" style={{ gap: 6, left: 20, position: 'absolute', right: 20, top: y - 86 }}>
        <TsText accessibilityRole="header" className="text-center text-ts-surface" variant="heading">
          Scan a room QR
        </TsText>
        <TsText className="text-center" style={{ color: SOFT, lineHeight: 20 }}>
          {"Point at the host's code."}
        </TsText>
      </View>

      <View
        accessibilityLiveRegion="polite"
        pointerEvents="none"
        style={{ alignItems: 'center', left: 0, position: 'absolute', right: 0, top: y + FRAME + 24 }}
      >
        <View
          style={{
            alignItems: 'center',
            backgroundColor: 'rgba(255,255,255,0.14)',
            borderColor: 'rgba(255,255,255,0.12)',
            borderRadius: 17,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 8,
            height: 34,
            paddingHorizontal: 14,
          }}
        >
          <View style={{ backgroundColor: note ? '#FF8A8F' : TS.accentOn, borderRadius: 4, height: 8, width: 8 }} />
          <TsText className="font-inter-medium text-ts-surface" style={{ fontSize: 14, lineHeight: 20 }}>
            {note ? 'Not a room QR. Try again.' : 'Looking for a room QR'}
          </TsText>
        </View>
      </View>

      <View style={{ bottom: (tabBarSpace || insets.bottom) + 12, gap: 16, left: 20, position: 'absolute', right: 20 }}>
        <TsText className="text-center" style={{ color: SOFT }} variant="meta">
          Only reads room QR codes. Nothing is saved.
        </TsText>
        <TsButton
          label="Find rooms on the map"
          onPress={() => {
            tapLight()
            router.navigate('/')
          }}
          variant="white"
        />
      </View>
      {found ? (
        <PresetSheet
          key={found.id}
          onBusy={setJoinBusy}
          onClose={() => {
            if (joinBusy) return
            dismissed.current = { at: Date.now(), id: found.id }
            setFound(null)
            locked.current = false
          }}
          onJoined={() => {
            setFound(null)
            locked.current = false
          }}
          room={found}
        />
      ) : null}
    </View>
  )
}
