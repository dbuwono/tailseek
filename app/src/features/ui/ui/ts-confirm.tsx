import { type ComponentRef, type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, Modal, Pressable, View } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { scheduleOnRN } from 'react-native-worklets'

import { TsButton } from '@/features/ui/ui/ts-button'
import { TS_SPRING } from '@/features/ui/ui/ts-press-scale'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapLight, tapSelection, tapSuccess, tapWarning } from '@/features/ui/util/haptics'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

const SCRIM = 'rgba(10,11,13,0.45)'

export type TsConfirmOptions = {
  /** The label of the button that says yes ("Leave"). */
  action: string
  body?: string
  /** The label of the button that says no; "Cancel" by default. */
  cancel?: string
  title: string
  /** `danger` makes the yes button red, for something that cannot be undone. */
  tone?: 'danger' | 'info'
}

type TsConfirmProps = TsConfirmOptions & {
  /** The sheet has slid away: take it off the screen. */
  onClosed: () => void
  /** The answer, at the tap: true for the action; false for Cancel, the scrim and hardware Back. */
  onResult: (ok: boolean) => void
}

/**
 * The confirm of the light look, in place of a system alert: a white bottom sheet over the whole app with a title, a
 * line, the action and Cancel. The scrim fades and the sheet slides up on the kit spring (at once with Reduce Motion).
 * Most callers want `useTsConfirm`.
 */
export function TsConfirm({
  action,
  body,
  cancel = 'Cancel',
  onClosed,
  onResult,
  title,
  tone = 'info',
}: TsConfirmProps) {
  const insets = useSafeAreaInsets()
  const reduce = useReducedMotion()
  const titleRef = useRef<ComponentRef<typeof View>>(null)
  const answered = useRef(false)
  const shown = useSharedValue(reduce ? 1 : 0)
  const height = useSharedValue(400)
  const scrim = useAnimatedStyle(() => ({ opacity: shown.get() }))
  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - shown.get()) * height.get() }] }))

  useEffect(() => {
    tapLight()
    if (!reduce) shown.set(withSpring(1, TS_SPRING))
    // Only on mount: the sheet opens once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const answer = (ok: boolean) => {
    if (answered.current) return
    answered.current = true
    if (!ok) tapSelection()
    else if (tone === 'danger') tapWarning()
    else tapSuccess()
    onResult(ok)
    if (reduce) return onClosed()
    shown.set(
      withTiming(0, { duration: 180 }, () => {
        'worklet'
        scheduleOnRN(onClosed)
      }),
    )
  }

  return (
    <Modal
      animationType="none"
      onRequestClose={() => answer(false)}
      onShow={() => {
        if (titleRef.current) AccessibilityInfo.sendAccessibilityEvent(titleRef.current, 'focus')
      }}
      transparent
      visible
    >
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Animated.View
          style={[{ backgroundColor: SCRIM, bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 }, scrim]}
        >
          <Pressable
            accessibilityLabel={cancel}
            accessibilityRole="button"
            onPress={() => answer(false)}
            style={{ flex: 1 }}
          />
        </Animated.View>
        <Animated.View
          accessibilityViewIsModal
          onLayout={(e) => height.set(e.nativeEvent.layout.height)}
          role="alertdialog"
          style={[
            {
              backgroundColor: TS.surface,
              borderTopLeftRadius: 28,
              borderTopRightRadius: 28,
              boxShadow: '0 -8px 32px rgba(10,11,13,0.12)',
              gap: 20,
              paddingBottom: 16 + insets.bottom,
              paddingHorizontal: TS_GUTTER,
              paddingTop: 24,
            },
            sheet,
          ]}
        >
          <View style={{ gap: 4 }}>
            <View accessibilityLabel={title} accessibilityRole="header" accessible ref={titleRef}>
              <TsText variant="heading">{title}</TsText>
            </View>
            {body ? <TsText className="text-ts-text-2">{body}</TsText> : null}
          </View>
          <View style={{ gap: 8 }}>
            <TsButton label={action} onPress={() => answer(true)} variant={tone === 'danger' ? 'danger' : 'primary'} />
            <TsButton label={cancel} onPress={() => answer(false)} variant="secondary" />
          </View>
        </Animated.View>
      </View>
    </Modal>
  )
}

/**
 * Asks with a `TsConfirm` and resolves true when the person takes the action. Render the second value once anywhere in
 * the screen:
 *
 *     const [confirm, confirmSheet] = useTsConfirm()
 *     confirm({ action: 'Leave', title: 'Leave this room?', tone: 'danger' }).then((ok) => ok && leave.mutate())
 */
export function useTsConfirm(): [(options: TsConfirmOptions) => Promise<boolean>, ReactNode] {
  const [options, setOptions] = useState<TsConfirmOptions | null>(null)
  const resolve = useRef<((ok: boolean) => void) | null>(null)
  const settle = (ok: boolean) => {
    resolve.current?.(ok)
    resolve.current = null
  }
  // The screen went away with the sheet open: that is a no.
  useEffect(() => () => resolve.current?.(false), [])

  const confirm = useCallback(
    (next: TsConfirmOptions) =>
      new Promise<boolean>((done) => {
        resolve.current?.(false)
        resolve.current = done
        setOptions(next)
      }),
    [],
  )
  return [confirm, options ? <TsConfirm {...options} onClosed={() => setOptions(null)} onResult={settle} /> : null]
}
