import { cn } from 'heroui-native/utils'
import { Text, type TextProps } from 'react-native'

const variants = {
  body: 'font-body text-sm leading-5 text-px-mist',
  button: 'font-pixel text-sm text-px-ink',
  label: 'font-pixel text-xs text-px-cream',
  led: 'font-led text-2xl text-px-led',
  title: 'font-pixel-bold text-lg tracking-wide text-px-cream',
} as const

export type PixelTextVariant = keyof typeof variants

/** Text in one of the five roles of the pixel theme. Silkscreen reads best in capitals; callers pass them. */
export function PixelText({ className, variant = 'body', ...props }: TextProps & { variant?: PixelTextVariant }) {
  return <Text className={cn(variants[variant], className)} {...props} />
}
