import type { ReactNode } from 'react'
import { Pressable, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { PixelIcon } from '@/features/pixel/ui/pixel-art'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'
import { GUTTER } from '@/features/pixel/util/pixel-layout'

type PixelHeaderProps = {
  /** Disables the back arrow, e.g. while a create runs. */
  backDisabled?: boolean
  /** One more line below the subtitle, cut at the edge. */
  detail?: string | null
  /** Leave out on a tab's root screen: there is nothing to go back to. */
  onBack?: () => void
  /** Pass for headers drawn over a camera or map, so taps outside the controls go through. */
  overlay?: boolean
  right?: ReactNode
  subtitle?: string
  title: string
}

/** The screen header with an optional back arrow: the arrow sits on the title's line, the subtitle below the title. */
export function PixelHeader({ backDisabled, detail, onBack, overlay, right, subtitle, title }: PixelHeaderProps) {
  const insets = useSafeAreaInsets()
  return (
    <View
      pointerEvents={overlay ? 'box-none' : undefined}
      style={{
        alignItems: 'flex-start',
        flexDirection: 'row',
        gap: 12,
        paddingBottom: 12,
        paddingHorizontal: GUTTER,
        paddingTop: insets.top + 16,
      }}
    >
      {onBack ? (
        <Pressable
          accessibilityLabel="Back"
          accessibilityRole="button"
          accessibilityState={{ disabled: backDisabled }}
          disabled={backDisabled}
          hitSlop={{ bottom: 12, left: 16, right: 16, top: 12 }}
          onPress={onBack}
          style={{ height: 24, justifyContent: 'center', marginTop: 2 }}
        >
          <PixelIcon color={PX.cream} name="back" />
        </Pressable>
      ) : null}
      <View className="flex-1 gap-1">
        <PixelText
          accessibilityRole="header"
          numberOfLines={2}
          style={{ includeFontPadding: false, lineHeight: 24 }}
          variant="title"
        >
          {title}
        </PixelText>
        {subtitle ? (
          <PixelText style={{ color: PX.dim }} variant="small">
            {subtitle}
          </PixelText>
        ) : null}
        {detail ? (
          <PixelText numberOfLines={1} style={{ color: PX.dim }} variant="small">
            {detail}
          </PixelText>
        ) : null}
      </View>
      {right}
    </View>
  )
}
