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
  closeDisabled?: boolean
  /** Actions pinned under the scrolling content, so a tall sheet never hides them behind the gesture bar. */
  footer?: ReactNode
  /** Centre the leading art, title and subtitle for a moment worth celebrating. */
  hero?: boolean
  leading?: ReactNode
  onHeaderPress?: () => void
  /** Mount a non-modal sheet inside TsScreen so map gestures can still dismiss it. */
  modal?: boolean
  onClose: () => void
  subtitle?: string
  title: string
  titleAfter?: ReactNode
}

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

function SheetClose({ disabled, floating, onClose }: { disabled?: boolean; floating?: boolean; onClose: () => void }) {
  return (
    <Pressable
      accessibilityLabel="Close"
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      hitSlop={8}
      onPress={onClose}
      style={({ pressed }) => ({
        alignItems: 'center',
        backgroundColor: TS.fill,
        borderRadius: 14,
        height: 28,
        justifyContent: 'center',
        opacity: disabled ? 0.4 : pressed ? 0.7 : 1,
        position: floating ? 'absolute' : 'relative',
        right: 0,
        top: 0,
        width: 28,
      })}
    >
      <TsIcon color={TS.text2} name="close" size={16} strokeWidth={2} />
    </Pressable>
  )
}

export function TsSheet({
  children,
  closeDisabled,
  footer,
  hero,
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
        contentContainerStyle={{
          gap: 16,
          paddingBottom: footer ? 8 : 16 + below,
          paddingHorizontal: TS_GUTTER,
          paddingTop: 8,
        }}
        keyboardShouldPersistTaps="handled"
        style={{ flexShrink: 1 }}
      >
        {hero ? (
          <View>
            <View style={{ alignItems: 'center', gap: 14, paddingHorizontal: 32 }}>
              {leading}
              <View style={{ alignItems: 'center', gap: 4 }}>
                <TsText accessibilityRole="header" className="text-center" numberOfLines={2} variant="heading">
                  {title}
                </TsText>
                {subtitle ? (
                  <TsText className="text-center text-ts-text-2" numberOfLines={2}>
                    {subtitle}
                  </TsText>
                ) : null}
              </View>
            </View>
            <SheetClose disabled={closeDisabled} floating onClose={onClose} />
          </View>
        ) : (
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
            <SheetClose disabled={closeDisabled} onClose={onClose} />
          </View>
        )}
        {children}
      </ScrollView>
      {footer ? (
        <View style={{ gap: 8, paddingBottom: 16 + below, paddingHorizontal: TS_GUTTER, paddingTop: 8 }}>{footer}</View>
      ) : null}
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
          <View style={{ backgroundColor: SCRIM, maxHeight: '90%' }}>{panel}</View>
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
