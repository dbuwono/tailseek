import { Pressable } from 'react-native'

import { TsText } from '@/features/ui/ui/ts-text'
import { tapSelection } from '@/features/ui/util/haptics'
import { TS } from '@/features/ui/util/ts-colors'

type TsSectionLinkProps = { accessibilityLabel: string; label?: string; onPress: () => void }

/** The jade link across from a section heading that opens the whole list. Its touch target is 44 dp. */
export function TsSectionLink({ accessibilityLabel, label = 'See all', onPress }: TsSectionLinkProps) {
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      hitSlop={12}
      onPress={() => {
        tapSelection()
        onPress()
      }}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      <TsText className="font-inter-medium" style={{ color: TS.accent, lineHeight: 20 }}>
        {label}
      </TsText>
    </Pressable>
  )
}
