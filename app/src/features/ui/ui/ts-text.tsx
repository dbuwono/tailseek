import { cn } from 'heroui-native/utils'
import { Text, type TextProps } from 'react-native'

const variants = {
  body: 'font-inter text-[15px] leading-[22px] text-ts-text',
  heading: 'font-display-extrabold text-[22px] leading-7 tracking-[-0.77px] text-ts-text',
  label: 'font-inter-semibold text-[11px] leading-[14px] tracking-[0.66px] uppercase text-ts-text-2',
  meta: 'font-inter text-[13px] leading-[18px] text-ts-text-2',
  price: 'font-inter-semibold text-[16px] leading-5 text-ts-text',
  rowTitle: 'font-inter-semibold text-[16px] leading-5 text-ts-text',
  title: 'font-display-extrabold text-[30px] leading-9 tracking-[-1.05px] text-ts-text',
} as const

export type TsTextVariant = keyof typeof variants

/** Choose weights by font class because each weight is a separate static font file. */
const BASE = { fontVariant: ['tabular-nums'], includeFontPadding: false } as const

export function TsText({ className, style, variant = 'body', ...props }: TextProps & { variant?: TsTextVariant }) {
  return <Text className={cn(variants[variant], className)} style={[BASE, style]} {...props} />
}
