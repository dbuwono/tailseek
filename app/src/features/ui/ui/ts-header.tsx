import type { ReactNode } from 'react'
import { Pressable, View } from 'react-native'

import { TsIcon } from '@/features/ui/ui/ts-icon'
import { TsText } from '@/features/ui/ui/ts-text'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

type TsHeaderProps = {
  /** `center` puts the title in the middle of the bar; `left` puts it after the back button. */
  align?: 'center' | 'left'
  /** Disables the back button, e.g. while a create runs. */
  backDisabled?: boolean
  /** Leave out on a tab's root screen: there is nothing to go back to. */
  onBack?: () => void
  /** One action at the right edge, e.g. a round icon button. Keep it 40 dp wide or less with a centred title. */
  right?: ReactNode
  /**
   * Leave out when a `TsLargeTitle` follows: the bar then holds only the buttons. A node in place of text (a chat's
   * person) fills the bar after the back button, whatever `align` says.
   */
  title?: ReactNode
}

/**
 * The 48 dp bar at the top of a pushed screen: a round back button on a fill tile, a small title, and an optional
 * action on the right. It sits inside `TsScreen`, which keeps it below the status bar.
 */
export function TsHeader({ align = 'center', backDisabled, onBack, right, title }: TsHeaderProps) {
  const center = align === 'center'
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12, height: 48, paddingHorizontal: TS_GUTTER }}>
      {onBack ? (
        <Pressable
          accessibilityLabel="Back"
          accessibilityRole="button"
          accessibilityState={{ disabled: !!backDisabled }}
          disabled={backDisabled}
          hitSlop={4}
          onPress={onBack}
          style={({ pressed }) => ({
            alignItems: 'center',
            backgroundColor: TS.fill,
            borderRadius: 20,
            height: 40,
            justifyContent: 'center',
            opacity: backDisabled ? 0.4 : pressed ? 0.7 : 1,
            width: 40,
          })}
        >
          <TsIcon name="back" size={20} strokeWidth={2} />
        </Pressable>
      ) : null}
      {title && typeof title !== 'string' ? <View style={{ flex: 1 }}>{title}</View> : null}
      {typeof title === 'string' && title ? (
        <TsText
          accessibilityRole="header"
          numberOfLines={1}
          // Centred against the whole bar, not the gap between the buttons: 52 dp each side clears a 40 dp button.
          style={
            center
              ? { left: TS_GUTTER + 52, position: 'absolute', right: TS_GUTTER + 52, textAlign: 'center' }
              : { flex: 1 }
          }
          variant="rowTitle"
        >
          {title}
        </TsText>
      ) : null}
      {right ? <View style={{ marginLeft: 'auto' }}>{right}</View> : null}
    </View>
  )
}
