import type { Preset } from '@tailseek/sdk'
import { useEffect, useRef, useState } from 'react'

import { useSession } from '@/features/auth/data-access/session-provider'
import { askLocationPermission } from '@/features/discover/data-access/use-location-fix'
import { useJoinRoom } from '@/features/discover/data-access/use-join-room'
import { PRESET_NAMES, PresetChooser } from '@/features/ui/ui/preset-chooser'
import { TsButton } from '@/features/ui/ui/ts-button'
import { TsSheet } from '@/features/ui/ui/ts-sheet'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapLight, tapSuccess } from '@/features/ui/util/haptics'
import { TS } from '@/features/ui/util/ts-colors'
import { roomTitle } from '@/features/ui/util/poster-look'

/** About how tall the sheet is above the tab bar; the map centres the room in the space above it. */
export const PRESET_SHEET_HEIGHT = 454

type Props = {
  /** Tells the screen a join is running, so a tap elsewhere does not close this sheet. */
  onBusy?: (busy: boolean) => void
  onClose: () => void
  /** The join worked; runs before the room screen opens. */
  onJoined: () => void
  room: { id: string; name: string }
}

/** Picks how you show up in this room, then joins. The preset you join with becomes your default. */
export function PresetSheet({ onBusy, onClose, onJoined, room }: Props) {
  const { profile } = useSession()
  const [preset, setPreset] = useState<Preset>(profile?.preset ?? 'ghost')
  const join = useJoinRoom(room.id, () => {
    tapSuccess()
    onJoined()
  })
  const busy = join.isPending
  const sent = useRef(false)
  useEffect(() => {
    onBusy?.(busy)
    return () => onBusy?.(false)
  }, [busy, onBusy])

  return (
    <TsSheet closeDisabled={busy} onClose={onClose} subtitle={roomTitle(room)} title="Join as…">
      <PresetChooser disabled={busy} onChange={setPreset} preset={preset} />
      <TsText variant="meta">{"We'll remember this choice."}</TsText>
      {join.errorMessage ? (
        <TsText accessibilityLiveRegion="polite" style={{ color: TS.down }} variant="meta">
          {join.errorMessage}
        </TsText>
      ) : null}
      {join.locationOff ? (
        <TsButton
          label="Allow location"
          onPress={() => void askLocationPermission().then((ok) => ok && join.reset())}
          variant="secondary"
        />
      ) : (
        <TsButton
          disabled={join.isPending}
          label={join.isPending ? 'Checking location…' : `Join as ${PRESET_NAMES[preset]}`}
          onPress={() => {
            // A second tap in the same frame would send a second join and open a second room screen.
            if (sent.current) return
            sent.current = true
            tapLight()
            join.mutate(preset, {
              onSettled: () => {
                sent.current = false
              },
            })
          }}
        />
      )}
    </TsSheet>
  )
}
