import { View } from 'react-native'
import Animated, { FadeInUp } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { TsIcon } from '@/features/ui/ui/ts-icon'
import { TsText } from '@/features/ui/ui/ts-text'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

type TsToastProps = {
  text: string
  /** A short word over the text ("Badge"); it is set as a small label. */
  title: string
  /** `success` adds a green check. */
  tone?: 'info' | 'success'
  /** Distance below the status bar; the default clears a `TsHeader`. */
  top?: number
}

/**
 * A short event floating at the top of the screen: a white card that drops in on a spring (at once with Reduce
 * Motion). It never takes touches, and screen readers hear it. The caller mounts it and takes it away.
 */
export function TsToast({ text, title, tone = 'info', top = 56 }: TsToastProps) {
  const insets = useSafeAreaInsets()
  return (
    <Animated.View
      entering={FadeInUp.springify().damping(18).stiffness(220)}
      pointerEvents="none"
      style={{ left: TS_GUTTER, position: 'absolute', right: TS_GUTTER, top: insets.top + top, zIndex: 10 }}
    >
      <View
        accessibilityLiveRegion="polite"
        style={{
          alignItems: 'center',
          backgroundColor: TS.surface,
          borderColor: TS.line,
          borderRadius: 16,
          borderWidth: 1,
          boxShadow: '0 2px 4px rgba(10,11,13,0.04), 0 12px 32px rgba(10,11,13,0.12)',
          flexDirection: 'row',
          gap: 12,
          paddingHorizontal: 14,
          paddingVertical: 12,
        }}
      >
        {tone === 'success' ? (
          <View
            style={{
              alignItems: 'center',
              backgroundColor: TS.upSoft,
              borderRadius: 16,
              height: 32,
              justifyContent: 'center',
              width: 32,
            }}
          >
            <TsIcon color={TS.up} name="check" size={18} strokeWidth={2.25} />
          </View>
        ) : null}
        <View style={{ flex: 1, gap: 2 }}>
          <TsText variant="label">{title}</TsText>
          <TsText>{text}</TsText>
        </View>
      </View>
    </Animated.View>
  )
}
