import { type ComponentRef, type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { useWindowDimensions, View } from 'react-native'

import { shareImage } from '@/features/card/data-access/share-image'
import { SHARE_H, SHARE_W } from '@/features/card/ui/share-frame'
import { TsButton } from '@/features/ui/ui/ts-button'
import { TsSheet } from '@/features/ui/ui/ts-sheet'
import { tapLight } from '@/features/ui/util/haptics'
import { TS_GUTTER } from '@/features/ui/util/ts-colors'

const LOGO_WAIT_MS = 3000
/** What the sheet puts around the card: its padding across, and its grabber, title, buttons and insets down. */
const CHROME_W = 2 * TS_GUTTER
const CHROME_H = 220

type ShareSheetProps = {
  /** The share card. It calls `onLogo` once for each of its `logoCount` remote logos, loaded or failed. */
  card: (onLogo: () => void) => ReactNode
  /** Shared instead when the image cannot be made or sent. */
  fallbackText: string
  logoCount: number
  onClose: () => void
  /** What a screen reader says for the image. */
  summary: string
}

/**
 * The share preview: the image as it will go out, scaled to fit, with Share and Cancel. The card on screen is the view
 * that is captured. Share waits for the remote logos, at most 3 s.
 */
export function ShareSheet({ card, fallbackText, logoCount, onClose, summary }: ShareSheetProps) {
  const ref = useRef<ComponentRef<typeof View>>(null)
  const { height, width } = useWindowDimensions()
  const scale = Math.min(1, (width - CHROME_W) / SHARE_W, (height * 0.75 - CHROME_H) / SHARE_H)
  const [settled, setSettled] = useState(0)
  const [timedOut, setTimedOut] = useState(false)
  const [sharing, setSharing] = useState(false)
  const onLogo = useCallback(() => setSettled((n) => n + 1), [])
  useEffect(() => {
    const id = setTimeout(() => setTimedOut(true), LOGO_WAIT_MS)
    return () => clearTimeout(id)
  }, [])
  const ready = timedOut || settled >= logoCount

  const share = async () => {
    tapLight()
    setSharing(true)
    await shareImage(ref, fallbackText)
    onClose()
  }

  return (
    <TsSheet closeDisabled={sharing} modal onClose={onClose} title="Share">
      {/* The round corners belong to the preview only: the captured view inside stays a plain 4:5 rectangle. */}
      <View
        style={{
          alignSelf: 'center',
          borderRadius: 20 * scale,
          height: SHARE_H * scale,
          overflow: 'hidden',
          width: SHARE_W * scale,
        }}
      >
        <View style={{ height: SHARE_H, transform: [{ scale }], transformOrigin: 'top left', width: SHARE_W }}>
          <View accessibilityLabel={summary} accessibilityRole="image" accessible collapsable={false} ref={ref}>
            {card(onLogo)}
          </View>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <TsButton disabled={sharing} label="Cancel" onPress={onClose} variant="secondary" />
        </View>
        <View style={{ flex: 1 }}>
          <TsButton
            accessibilityLabel={ready ? 'Share the image' : 'Preparing the image'}
            disabled={!ready || sharing}
            label={sharing ? 'Sharing…' : ready ? 'Share' : 'Preparing…'}
            onPress={() => void share()}
          />
        </View>
      </View>
    </TsSheet>
  )
}
