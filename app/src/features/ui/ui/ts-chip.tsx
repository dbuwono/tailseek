import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapSelection } from '@/features/ui/util/haptics'
import { TS } from '@/features/ui/util/ts-colors'

/**
 * A 34 dp filter pill: a soft fill, or black with white text when it is the active filter. The tap area is 44 dp. It
 * shrinks a little while pressed, and ticks when the tap changes the filter.
 */
export function TsChip({ active, label, onPress }: { active?: boolean; label: string; onPress: () => void }) {
  return (
    <TsPressScale
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      hitSlop={{ bottom: 5, top: 5 }}
      onPress={() => {
        if (!active) tapSelection()
        onPress()
      }}
      style={{
        backgroundColor: active ? TS.primary : TS.fill,
        borderRadius: 17,
        height: 34,
        justifyContent: 'center',
        paddingHorizontal: 16,
      }}
    >
      <TsText
        className={active ? 'font-inter-semibold text-ts-surface' : 'font-inter-medium'}
        style={{ fontSize: 14, lineHeight: 20 }}
      >
        {label}
      </TsText>
    </TsPressScale>
  )
}
