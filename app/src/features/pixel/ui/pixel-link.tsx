import { Pressable } from 'react-native'

import { PixelText } from '@/features/pixel/ui/pixel-text'

type PixelLinkProps = {
  accessibilityRole?: 'button' | 'link'
  color?: string
  label: string
  onPress: () => void
}

/** Underlined small text that acts: legal links, credits, a quiet DELETE ACCOUNT. 44 dp tall to tap. */
export function PixelLink({ accessibilityRole = 'link', color, label, onPress }: PixelLinkProps) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole={accessibilityRole}
      onPress={onPress}
      style={{ justifyContent: 'center', minHeight: 44 }}
    >
      {/* An undefined `color` in `style` would wipe the variant's colour class, leaving the dark native default. */}
      <PixelText style={{ textDecorationLine: 'underline', ...(color && { color }) }} variant="small">
        {label}
      </PixelText>
    </Pressable>
  )
}
