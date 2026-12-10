import * as Sharing from 'expo-sharing'
import type { ComponentRef, RefObject } from 'react'
import type { View } from 'react-native'
import { captureRef } from 'react-native-view-shot'

import { shareImageWith } from '@/features/card/data-access/share-image-with'
import { shareMessage } from '@/features/card/util/share-message'

/** Shares the view as a 1080×1350 PNG; when that cannot be done, it shares `fallbackText`. */
export function shareImage(ref: RefObject<ComponentRef<typeof View> | null>, fallbackText: string) {
  return shareImageWith(
    {
      capture: (r) => captureRef(r, { format: 'png', height: 1350, quality: 1, result: 'tmpfile', width: 1080 }),
      isAvailable: Sharing.isAvailableAsync,
      shareFile: (uri) => Sharing.shareAsync(uri, { dialogTitle: 'Share', mimeType: 'image/png' }),
      shareText: shareMessage,
    },
    ref,
    fallbackText,
  )
}
