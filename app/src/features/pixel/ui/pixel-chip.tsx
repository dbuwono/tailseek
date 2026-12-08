import { View } from 'react-native'

import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'

const TONES = {
  check: { bg: '#1D9BF0', fg: '#FFFFFF' },
  coral: { bg: PX.raised, fg: PX.coral },
  gold: { bg: PX.raised, fg: '#FFC94A' },
  green: { bg: PX.raised, fg: PX.green },
  plain: { bg: PX.raised, fg: PX.gold },
  violet: { bg: PX.raised, fg: '#B98CFF' },
} as const

/** A small status label: ★ OFFICIAL, 23 IN, LIVE, +2.4%, NEW FACE, ✓ VERIFIED. */
export function PixelChip({ label, tone = 'plain' }: { label: string; tone?: keyof typeof TONES }) {
  const t = TONES[tone]
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        backgroundColor: t.bg,
        boxShadow: `0 -2px 0 0 ${PX.ink}, 0 2px 0 0 ${PX.ink}, -2px 0 0 0 ${PX.ink}, 2px 0 0 0 ${PX.ink}`,
        height: 22,
        justifyContent: 'center',
        paddingHorizontal: 8,
      }}
    >
      <PixelText style={{ color: t.fg, fontSize: 10 }} variant="button">
        {label}
      </PixelText>
    </View>
  )
}

/** A count on a corner (unread alerts). */
export function PixelBadge({ count }: { count: number }) {
  return (
    <View
      accessibilityLabel={`${count} new`}
      style={{
        alignItems: 'center',
        backgroundColor: PX.magenta,
        boxShadow: `0 0 0 2px ${PX.ink}`,
        height: 18,
        justifyContent: 'center',
        minWidth: 18,
        paddingHorizontal: 4,
      }}
    >
      <PixelText style={{ color: PX.ink, fontSize: 16, lineHeight: 18 }} variant="number">
        {count}
      </PixelText>
    </View>
  )
}
