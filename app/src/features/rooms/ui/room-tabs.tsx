import { Pressable, View } from 'react-native'

import { TsText } from '@/features/ui/ui/ts-text'
import { tapSelection } from '@/features/ui/util/haptics'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

type RoomTabsProps<T extends string> = {
  accessibilityLabel?: string
  onChange: (v: T) => void
  options: readonly { label: string; value: T }[]
  value: T
}

export function RoomTabs<T extends string>({ accessibilityLabel, onChange, options, value }: RoomTabsProps<T>) {
  return (
    <View
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="tablist"
      style={{
        borderBottomColor: TS.line,
        borderBottomWidth: 1,
        flexDirection: 'row',
        gap: 24,
        paddingHorizontal: TS_GUTTER,
      }}
    >
      {options.map((o) => {
        const on = o.value === value
        return (
          <Pressable
            accessibilityLabel={o.label}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            hitSlop={{ left: 12, right: 12 }}
            key={o.value}
            onPress={() => {
              if (on) return
              tapSelection()
              onChange(o.value)
            }}
            style={{
              borderBottomColor: on ? TS.accent : 'transparent',
              borderBottomWidth: 2,
              height: 44,
              justifyContent: 'center',
            }}
          >
            <TsText
              className={on ? 'font-inter-semibold' : 'font-inter-medium text-ts-text-2'}
              style={{ fontSize: 16 }}
            >
              {o.label}
            </TsText>
          </Pressable>
        )
      })}
    </View>
  )
}
