import { cn } from 'heroui-native/utils'
import type { ReactNode } from 'react'
import { Text, type TextProps } from 'react-native'

const variants = {
  body: 'font-body text-[15px] leading-5 text-px-cream',
  button: 'font-pixel text-[13px] tracking-widest',
  label: 'font-pixel text-[11px] tracking-widest text-px-lavender',
  number: 'font-led text-[26px] text-px-amber',
  small: 'font-body text-[13px] leading-[18px] text-px-lavender',
  title: 'font-pixel text-lg tracking-wider text-px-cream',
} as const

export type PixelTextVariant = keyof typeof variants

/** Pixelify Sans has a broken fi/fl ligature ("fill" reads "All"); a zero-width non-joiner after f keeps them apart. */
const unlig = (c: ReactNode): ReactNode =>
  typeof c === 'string' ? c.replace(/f(?=[il])/g, 'f\u200C') : Array.isArray(c) ? c.map(unlig) : c

/** Text in one of the six roles of the night theme. Silkscreen reads best in capitals; callers pass them. */
export function PixelText({
  children,
  className,
  variant = 'body',
  ...props
}: TextProps & { variant?: PixelTextVariant }) {
  return (
    <Text className={cn(variants[variant], className)} {...props}>
      {variant === 'body' || variant === 'small' ? unlig(children) : children}
    </Text>
  )
}
