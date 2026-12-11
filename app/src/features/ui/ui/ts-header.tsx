import type { ReactNode } from 'react'
import { Pressable, View } from 'react-native'

import { TsIcon } from '@/features/ui/ui/ts-icon'
import { TsText } from '@/features/ui/ui/ts-text'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

type TsHeaderProps = {
  align?: 'center' | 'left'
  backDisabled?: boolean
  onBack?: () => void
  right?: ReactNode
  title?: ReactNode
}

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
          // Reserve equal side space so an action button cannot pull the title off centre.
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
