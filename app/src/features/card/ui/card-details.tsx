import type { Badge, NarrativeSlice } from '@tailseek/sdk'
import { View } from 'react-native'

import { badgeLabel } from '@/features/card/util/card-view'
import { PixelChip } from '@/features/pixel/ui/pixel-chip'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'

/** The Narrative DNA bars of a card: one bar per category. Nothing shows with no slice. */
export function NarrativeDna({ slices }: { slices: readonly NarrativeSlice[] }) {
  if (slices.length === 0) return null
  return (
    <View accessibilityLabel="Narrative DNA" className="gap-2" style={{ marginTop: 4 }}>
      <PixelText variant="label">NARRATIVE DNA</PixelText>
      {slices.map((s) => (
        <View
          accessibilityLabel={`${s.category} ${Math.round(s.pct)} percent`}
          accessible
          className="gap-1"
          key={s.category}
        >
          <View className="flex-row justify-between">
            <PixelText variant="small">{s.category}</PixelText>
            <PixelText variant="small">{`${Math.round(s.pct)}%`}</PixelText>
          </View>
          <View style={{ backgroundColor: PX.edge, height: 8 }}>
            <View
              style={{
                backgroundColor: PX.amber,
                height: 8,
                width: `${Math.max(0, Math.min(100, s.pct))}%`,
              }}
            />
          </View>
        </View>
      ))}
    </View>
  )
}

/** The badges of a card with the day each was earned. Nothing shows with no badge. */
export function Badges({ badges }: { badges: readonly Badge[] }) {
  if (badges.length === 0) return null
  return (
    <View className="gap-2" style={{ marginTop: 4 }}>
      <PixelText variant="label">BADGES</PixelText>
      {badges.map((b) => (
        <View className="flex-row items-center gap-2" key={b.id}>
          <PixelChip label={badgeLabel(b.id).toUpperCase()} tone="violet" />
          <PixelText variant="small">
            {new Date(b.earnedAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}
          </PixelText>
        </View>
      ))}
    </View>
  )
}
