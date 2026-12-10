import type { PressableProps } from 'react-native'

import { TsLineIcon, type TsPathName } from '@/features/ui/ui/ts-line-icon'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsText } from '@/features/ui/ui/ts-text'
import { TS } from '@/features/ui/util/ts-colors'

const FILL = { danger: TS.down, primary: TS.primary, secondary: TS.fill, white: TS.surface } as const

type TsButtonProps = Omit<PressableProps, 'children' | 'style'> & {
  /** A line icon left of the label, in the label's colour. */
  icon?: TsPathName
  label: string
  /** 44 dp tall with 14 dp text, for a row or a state; the default is 52 dp. */
  small?: boolean
  variant?: keyof typeof FILL
}

/**
 * A pill button: `primary` is black with white text (one a screen), `secondary` a soft fill tile, `white` a white tile
 * with a hairline, `danger` red with white text for a confirm that cannot be undone. Never under 44 dp tall. It
 * shrinks a little while pressed.
 */
export function TsButton({ disabled, icon, label, small, variant = 'primary', ...props }: TsButtonProps) {
  const solid = variant === 'primary' || variant === 'danger'
  return (
    <TsPressScale
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      style={{
        alignItems: 'center',
        backgroundColor: FILL[variant],
        borderColor: TS.line,
        borderRadius: 26,
        borderWidth: variant === 'white' ? 1 : 0,
        flexDirection: 'row',
        gap: 8,
        height: small ? 44 : 52,
        justifyContent: 'center',
        opacity: disabled ? 0.4 : 1,
        paddingHorizontal: small ? 18 : 24,
      }}
      {...props}
    >
      {icon ? <TsLineIcon color={solid ? TS.surface : TS.text} name={icon} size={small ? 16 : 18} /> : null}
      <TsText
        className={solid ? 'text-ts-surface' : undefined}
        numberOfLines={1}
        style={{ fontSize: small ? 14 : 16 }}
        variant="rowTitle"
      >
        {label}
      </TsText>
    </TsPressScale>
  )
}
