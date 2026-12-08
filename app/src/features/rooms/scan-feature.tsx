import type { SpectateResponse } from '@tailseek/sdk'
import { CameraView, useCameraPermissions } from 'expo-camera'
import { useIsFocused, useRouter } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { AppState, Linking, Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { API_URL, apiFetch } from '@/features/auth/data-access/api-fetch'
import { PresetSheet } from '@/features/discover/ui/preset-sheet'
import { parseRoomUrl } from '@/features/discover/util/parse-room-url'
import { NightSky } from '@/features/pixel/ui/night-sky'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelIcon } from '@/features/pixel/ui/pixel-art'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PixelToast } from '@/features/pixel/ui/pixel-toast'
import { PX } from '@/features/pixel/util/pixel-colors'

const TOAST_EVERY_MS = 2000
const NAME_WAIT_MS = 3000
const REOPEN_MS = 3000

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

/** Scans a room QR and hands the room to the preset sheet. It never joins by itself. The scanned text is not logged. */
export function ScanFeature() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const focused = useIsFocused()
  const [permission, request, refresh] = useCameraPermissions()
  const [found, setFound] = useState<{ id: string; name: string } | null>(null)
  const [joinBusy, setJoinBusy] = useState(false)
  const [note, setNote] = useState(false)
  // Set at the first QR of a room, so the frames that follow cannot start a second lookup.
  const locked = useRef(false)
  const lastToast = useRef(0)
  // The room whose sheet was just dismissed; the camera may still point at its QR.
  const dismissed = useRef({ at: 0, id: '' })

  // Back from the system settings after granting the camera: look again.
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
    // ponytail: the QR base is the API origin; when O2 (host and domain) lands it may differ, so give it its own setting.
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

  const back = (
    <Pressable
      accessibilityLabel="Back"
      accessibilityRole="button"
      hitSlop={12}
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
    >
      <PixelIcon color={PX.cream} name="back" />
    </Pressable>
  )

  if (!permission?.granted) {
    return (
      <NightSky>
        <View className="px-4 pb-3" style={{ paddingTop: insets.top + 16 }}>
          {back}
        </View>
        <View className="flex-1 justify-center p-4">
          <PixelPanel>
            <View className="items-center gap-3 p-5">
              <PixelText accessibilityRole="header" className="text-center" variant="title">
                SCAN A ROOM QR
              </PixelText>
              <PixelText className="text-center" variant="small">
                Irbis uses the camera only to read a room QR on this screen. Nothing is recorded or saved.
              </PixelText>
              {permission ? (
                <PixelButton
                  label={permission.canAskAgain ? 'ALLOW CAMERA' : 'OPEN SETTINGS'}
                  onPress={() => (permission.canAskAgain ? void request() : void Linking.openSettings())}
                />
              ) : null}
              {permission && !permission.canAskAgain ? (
                <PixelText className="text-center" variant="small">
                  The camera is off for Irbis. Turn it on in Settings, then come back.
                </PixelText>
              ) : null}
            </View>
          </PixelPanel>
        </View>
      </NightSky>
    )
  }

  return (
    <NightSky>
      <CameraView
        active={focused}
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        facing="back"
        onBarcodeScanned={onScan}
        style={StyleSheet.absoluteFill}
      />
      <View
        className="flex-row items-center gap-3 px-4"
        pointerEvents="box-none"
        style={{ paddingTop: insets.top + 16 }}
      >
        {back}
        <PixelText accessibilityRole="header" variant="title">
          SCAN A ROOM QR
        </PixelText>
      </View>
      {note ? (
        <View pointerEvents="none" style={{ left: 12, position: 'absolute', right: 12, top: insets.top + 64 }}>
          <PixelToast text="Not a Tailseek room QR." title="TRY AGAIN" tone="danger" />
        </View>
      ) : null}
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
    </NightSky>
  )
}
