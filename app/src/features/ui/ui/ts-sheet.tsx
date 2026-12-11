import type { ReactNode } from 'react'
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { FloatingSheet } from '@/features/pixel/ui/pixel-sheet'
import { useKeyboardOpen } from '@/features/ui/data-access/use-keyboard-open'
import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'
import { TsIcon } from '@/features/ui/ui/ts-icon'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapLight } from '@/features/ui/util/haptics'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'
import { sheetBottom } from '@/features/ui/util/sheet-bottom'

const SCRIM = 'rgba(10,11,13,0.45)'

type TsSheetProps = {
  children: ReactNode
  /** Holds the sheet open (no X, no swipe, no scrim tap) while a request runs. */
  closeDisabled?: boolean
  /** Shown left of the title, e.g. the member's avatar. */
  leading?: ReactNode
  /** Makes the leading part and the title one button, e.g. a member's avatar and name that open their profile. */
  onHeaderPress?: () => void
  /**
   * In a Modal over the whole app, with a dim scrim and the bottom safe area. Without it the sheet floats inside its
   * screen and the screen stays live around it (a map tap can still close it); it then reaches down behind the
   * floating tab bar, so place it directly inside `TsScreen`.
   */
  modal?: boolean
  onClose: () => void
  subtitle?: string
  title: string
  /** Shown right after the title, e.g. the verified seal. */
  titleAfter?: ReactNode
}

/** The header body: a plain row, or one pressable (feedback and a light haptic) when it opens something. */
function HeaderTap({ children, onPress }: { children: ReactNode; onPress?: () => void }) {
  const style = { alignItems: 'flex-start', flex: 1, flexDirection: 'row', gap: 12 } as const
  if (!onPress) return <View style={style}>{children}</View>
  return (
    <TsPressScale
      accessibilityRole="button"
      onPress={() => {
        tapLight()
        onPress()
      }}
      scale={0.98}
      style={style}
    >
      {children}
    </TsPressScale>
  )
}

/**
 * The one bottom sheet of the light look: white, full width, 28 dp top corners, a grabber, then a title row with the
 * X. Its content scrolls when it is taller than three quarters of the screen. It takes the props of PixelSheet, less
 * the pixel-only ones (`accent`, `edge`, `titleIsName`), so a caller swaps the name and drops those.
 */
export function TsSheet({
  children,
  closeDisabled,
  leading,
  modal,
  onClose,
  onHeaderPress,
  subtitle,
  title,
  titleAfter,
}: TsSheetProps) {
  const insets = useSafeAreaInsets()
  const keyboard = useKeyboardOpen()
  const tabBarSpace = useTabBarSpace()
  const below = sheetBottom({ insetBottom: insets.bottom, keyboard, modal: !!modal, tabBarSpace })
  const panel = (
    <View
      style={{
        backgroundColor: TS.surface,
        borderTopLeftRadius: 28,
        borderTopRightRadius: 28,
        boxShadow: '0 -8px 32px rgba(10,11,13,0.12)',
        flexShrink: 1,
      }}
    >
      <View style={{ alignItems: 'center', height: 20, justifyContent: 'center' }}>
        <View style={{ backgroundColor: TS.fill2, borderRadius: 3, height: 5, width: 36 }} />
      </View>
      <ScrollView
        contentContainerStyle={{ gap: 16, paddingBottom: 16 + below, paddingHorizontal: TS_GUTTER, paddingTop: 8 }}
        keyboardShouldPersistTaps="handled"
        style={{ flexShrink: 1 }}
      >
        <View style={{ alignItems: 'flex-start', flexDirection: 'row', gap: 12 }}>
          <HeaderTap onPress={onHeaderPress}>
            {leading}
            <View style={{ flex: 1, gap: 4 }}>
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
                <TsText accessibilityRole="header" numberOfLines={2} style={{ flexShrink: 1 }} variant="heading">
                  {title}
                </TsText>
                {titleAfter}
              </View>
              {subtitle ? (
                <TsText className="text-ts-text-2" numberOfLines={2}>
                  {subtitle}
                </TsText>
              ) : null}
            </View>
          </HeaderTap>
          <Pressable
            accessibilityLabel="Close"
            accessibilityRole="button"
            accessibilityState={{ disabled: !!closeDisabled }}
            disabled={closeDisabled}
            hitSlop={8}
            onPress={onClose}
            style={({ pressed }) => ({
              alignItems: 'center',
              backgroundColor: TS.fill,
              borderRadius: 14,
              height: 28,
              justifyContent: 'center',
              opacity: closeDisabled ? 0.4 : pressed ? 0.7 : 1,
              width: 28,
            })}
          >
            <TsIcon color={TS.text2} name="close" size={16} strokeWidth={2} />
          </Pressable>
        </View>
        {children}
      </ScrollView>
    </View>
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
            style={{ backgroundColor: SCRIM, flex: 1 }}
          />
          <View style={{ backgroundColor: SCRIM, maxHeight: '75%' }}>{panel}</View>
        </KeyboardAvoidingView>
      </Modal>
    )
  }
  return (
    <FloatingSheet closeDisabled={closeDisabled} inset={0} onClose={onClose}>
      {panel}
    </FloatingSheet>
  )
}
