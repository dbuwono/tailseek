import { type ComponentRef, type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { useWindowDimensions, View } from 'react-native'

import { shareImage } from '@/features/card/data-access/share-image'
import { SHARE_H, SHARE_W } from '@/features/card/ui/share-frame'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelSheet } from '@/features/pixel/ui/pixel-sheet'
import { GUTTER } from '@/features/pixel/util/pixel-layout'

const LOGO_WAIT_MS = 3000
/** What the sheet puts around the card: its edge and padding across, and its title, buttons and insets down. */
const CHROME_W = 2 * GUTTER + 6 + 32
const CHROME_H = 200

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
 * The share preview: the image as it will go out, scaled to fit, with SHARE and CANCEL. The card on screen is the view
 * that is captured. SHARE waits for the remote logos, at most 3 s.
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
    setSharing(true)
    await shareImage(ref, fallbackText)
    onClose()
  }

  return (
    <PixelSheet closeDisabled={sharing} modal onClose={onClose} title="SHARE">
      <View style={{ alignSelf: 'center', height: SHARE_H * scale, width: SHARE_W * scale }}>
        <View style={{ height: SHARE_H, transform: [{ scale }], transformOrigin: 'top left', width: SHARE_W }}>
          <View accessibilityLabel={summary} accessibilityRole="image" accessible collapsable={false} ref={ref}>
            {card(onLogo)}
          </View>
        </View>
      </View>
      <View className="flex-row gap-3">
        <PixelButton disabled={sharing} fill label="CANCEL" onPress={onClose} variant="secondary" />
        <PixelButton
          accessibilityLabel={ready ? 'Share the image' : 'Preparing the image'}
          disabled={!ready}
          fill
          label={ready ? 'SHARE' : 'PREPARING…'}
          loading={sharing}
          onPress={() => void share()}
        />
      </View>
    </PixelSheet>
  )
}
