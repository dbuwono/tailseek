import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapLight } from '@/features/ui/util/haptics'
import { TS } from '@/features/ui/util/ts-colors'

type DangerButtonProps = {
  /** The request runs: the button shows `busyLabel` and takes no tap. */
  busy?: boolean
  busyLabel: string
  label: string
  onPress: () => void
  /** 44 dp tall with 14 dp text, like a small `TsButton`; the default is 52 dp. */
  small?: boolean
}

/** The red pill that confirms something that cannot be undone (Delete, Block). It has the shape of `TsButton`. */
export function DangerButton({ busy, busyLabel, label, onPress, small }: DangerButtonProps) {
  // The label follows the text, so a screen reader hears "Deleting…" too.
  const text = busy ? busyLabel : label
  return (
    <TsPressScale
      accessibilityLabel={text}
      accessibilityRole="button"
      accessibilityState={{ busy: !!busy, disabled: !!busy }}
      disabled={busy}
      onPress={() => {
        tapLight()
        onPress()
      }}
      style={{
        alignItems: 'center',
        backgroundColor: TS.down,
        borderRadius: 26,
        height: small ? 44 : 52,
        justifyContent: 'center',
        opacity: busy ? 0.6 : 1,
        paddingHorizontal: small ? 18 : 24,
      }}
    >
      <TsText className="text-ts-surface" numberOfLines={1} style={{ fontSize: small ? 14 : 16 }} variant="rowTitle">
        {text}
      </TsText>
    </TsPressScale>
  )
}
