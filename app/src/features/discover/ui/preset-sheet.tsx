import type { Preset } from '@tailseek/sdk'
import { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'

import { useSession } from '@/features/auth/data-access/session-provider'
import { askLocationPermission } from '@/features/discover/data-access/use-location-fix'
import { useJoinRoom } from '@/features/discover/data-access/use-join-room'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelOption } from '@/features/pixel/ui/pixel-controls'
import { PixelSheet } from '@/features/pixel/ui/pixel-sheet'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'

/** About how tall the sheet is; the map centres the room in the space above it. */
export const PRESET_SHEET_HEIGHT = 480

const CHOICES: { line: string; preset: Preset }[] = [
  { line: 'Counted only. Nobody sees you.', preset: 'ghost' },
  { line: 'Tokens, hold time, conviction. Waves on.', preset: 'social' },
  { line: 'Social plus name, value, photo, meet point.', preset: 'open' },
]

/**
 * Picks how you show up in this room, then joins. The preset you join with becomes your default.
 * ponytail: Customize (A4 step 2, per-field switches) comes later; the three presets are the whole picker for now.
 */
type Props = {
  /** Tells the screen a join is running, so a tap elsewhere does not close this sheet. */
  onBusy?: (busy: boolean) => void
  onClose: () => void
  /** The join worked; runs before the room screen opens. */
  onJoined: () => void
  room: { id: string; name: string }
}

export function PresetSheet({ onBusy, onClose, onJoined, room }: Props) {
  const { profile } = useSession()
  const [preset, setPreset] = useState<Preset>(profile?.preset ?? 'ghost')
  const join = useJoinRoom(room.id, onJoined)
  const busy = join.isPending
  const sent = useRef(false)
  useEffect(() => {
    onBusy?.(busy)
    return () => onBusy?.(false)
  }, [busy, onBusy])

  return (
    <PixelSheet closeDisabled={busy} edge={PX.magenta} onClose={onClose} subtitle={room.name} title="JOIN AS…">
      <View accessibilityRole="radiogroup" className="gap-2">
        {CHOICES.map((c) => (
          <PixelOption
            accessibilityLabel={`${c.preset}. ${c.line}`}
            disabled={busy}
            key={c.preset}
            label={c.preset.toUpperCase()}
            line={c.line}
            onPress={() => setPreset(c.preset)}
            selected={c.preset === preset}
          />
        ))}
      </View>
      <PixelText variant="small">{"We'll remember this choice."}</PixelText>
      {join.errorMessage ? (
        <PixelText accessibilityLiveRegion="polite" style={{ color: PX.coral }} variant="small">
          {join.errorMessage}
        </PixelText>
      ) : null}
      {join.locationOff ? (
        <PixelButton
          label="ALLOW LOCATION"
          onPress={() => void askLocationPermission().then((ok) => ok && join.reset())}
          variant="secondary"
        />
      ) : (
        <PixelButton
          disabled={join.isPending}
          label={join.isPending ? 'CHECKING LOCATION…' : `JOIN AS ${preset.toUpperCase()}`}
          onPress={() => {
            // A second tap in the same frame would send a second join and open a second room screen.
            if (sent.current) return
            sent.current = true
            join.mutate(preset, {
              onSettled: () => {
                sent.current = false
              },
            })
          }}
        />
      )}
    </PixelSheet>
  )
}
