import { type ReactNode, useEffect, useMemo, useState } from 'react'
import {
  Animated,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useReduceMotion } from '@/features/pixel/data-access/use-reduce-motion'
import { PixelIcon } from '@/features/pixel/ui/pixel-art'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'
import { GUTTER } from '@/features/pixel/util/pixel-layout'

const SWIPE_CLOSE = 50

type PixelSheetProps = {
  accent?: string
  children: ReactNode
  closeDisabled?: boolean
  edge?: string
  leading?: ReactNode
  modal?: boolean
  onClose: () => void
  subtitle?: string
  title: string
  /** For a title that is a name: the body font, which keeps its case (the pixel font is capitals only). */
  titleIsName?: boolean
  titleAfter?: ReactNode
}

export function PixelSheet({
  accent,
  children,
  closeDisabled,
  edge = PX.edge,
  leading,
  modal,
  onClose,
  subtitle,
  title,
  titleAfter,
  titleIsName,
}: PixelSheetProps) {
  const insets = useSafeAreaInsets()
  const keyboard = useKeyboardOpen()
  const panel = (
    <PixelPanel accent={accent} edge={edge} fill={PX.panel} style={{ flexShrink: 1 }}>
      <ScrollView
        contentContainerStyle={{ gap: 12, padding: 16 }}
        keyboardShouldPersistTaps="handled"
        style={{ flexShrink: 1 }}
      >
        <View className="flex-row items-start gap-3">
          {leading}
          <View className="flex-1 gap-1">
            <View className="flex-row items-center gap-2">
              <PixelText
                accessibilityRole="header"
                numberOfLines={2}
                style={titleIsName ? { flexShrink: 1, fontSize: 18, lineHeight: 24 } : { flexShrink: 1 }}
                variant={titleIsName ? 'body' : 'title'}
              >
                {title}
              </PixelText>
              {titleAfter}
            </View>
            {subtitle ? (
              <PixelText numberOfLines={2} style={{ color: PX.dim }} variant="small">
                {subtitle}
              </PixelText>
            ) : null}
          </View>
          <Pressable
            accessibilityLabel="Close"
            accessibilityRole="button"
            accessibilityState={{ disabled: closeDisabled }}
            disabled={closeDisabled}
            hitSlop={14}
            onPress={onClose}
            style={{ height: 24, justifyContent: 'center' }}
          >
            <PixelIcon color={closeDisabled ? PX.dim : PX.cream} name="close" />
          </Pressable>
        </View>
        {children}
      </ScrollView>
    </PixelPanel>
  )

  if (modal) {
    return (
      <Modal animationType="slide" onRequestClose={closeDisabled ? () => undefined : onClose} transparent visible>
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
          <Pressable
            accessibilityLabel="Close"
            accessibilityRole="button"
            disabled={closeDisabled}
            onPress={onClose}
            style={{ backgroundColor: '#0008', flex: 1 }}
          />
          <View
            style={{
              backgroundColor: '#0008',
              maxHeight: '75%',
              paddingBottom: GUTTER + (keyboard ? 0 : insets.bottom),
              paddingHorizontal: GUTTER,
            }}
          >
            {panel}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    )
  }
  return (
    <FloatingSheet closeDisabled={closeDisabled} onClose={onClose}>
      {panel}
    </FloatingSheet>
  )
}

/** True while the software keyboard is up; it then covers the gesture bar, so the sheet drops that inset. */
export function useKeyboardOpen() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setOpen(true))
    const hide = Keyboard.addListener('keyboardDidHide', () => setOpen(false))
    return () => {
      show.remove()
      hide.remove()
    }
  }, [])
  return open
}

export function FloatingSheet({
  children,
  closeDisabled,
  inset = GUTTER,
  onClose,
}: {
  children: ReactNode
  closeDisabled?: boolean
  inset?: number
  onClose: () => void
}) {
  const reduce = useReduceMotion()
  const { height } = useWindowDimensions()
  const [y] = useState(() => new Animated.Value(height))
  useEffect(() => {
    if (reduce) y.setValue(0)
    else Animated.timing(y, { duration: 220, toValue: 0, useNativeDriver: true }).start()
  }, [reduce, y])
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => !closeDisabled && g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderRelease: (_, g) => g.dy > SWIPE_CLOSE && !closeDisabled && onClose(),
      }),
    [closeDisabled, onClose],
  )
  return (
    <Animated.View
      style={{
        bottom: inset,
        left: inset,
        maxHeight: height * 0.75,
        position: 'absolute',
        right: inset,
        transform: [{ translateY: y }],
      }}
      {...pan.panHandlers}
    >
      {children}
    </Animated.View>
  )
}
