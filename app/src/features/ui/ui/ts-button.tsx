import type { PressableProps } from 'react-native'

import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsText } from '@/features/ui/ui/ts-text'
import { TS } from '@/features/ui/util/ts-colors'

const FILL = { primary: TS.primary, secondary: TS.fill, white: TS.surface } as const

type TsButtonProps = Omit<PressableProps, 'children' | 'style'> & {
  label: string
  /** 44 dp tall with 14 dp text, for a row or a state; the default is 52 dp. */
  small?: boolean
  variant?: keyof typeof FILL
}

/**
 * A pill button: `primary` is black with white text (one a screen), `secondary` a soft fill tile, `white` a white tile
 * with a hairline. Never under 44 dp tall. It shrinks a little while pressed.
 */
export function TsButton({ disabled, label, small, variant = 'primary', ...props }: TsButtonProps) {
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
        height: small ? 44 : 52,
        justifyContent: 'center',
        opacity: disabled ? 0.4 : 1,
        paddingHorizontal: small ? 18 : 24,
      }}
      {...props}
    >
      <TsText
        className={variant === 'primary' ? 'text-ts-surface' : undefined}
        numberOfLines={1}
        style={{ fontSize: small ? 14 : 16 }}
        variant="rowTitle"
      >
        {label}
      </TsText>
    </TsPressScale>
  )
}
