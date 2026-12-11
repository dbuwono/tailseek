import type { Preset } from '@tailseek/sdk'
import { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'

import { useSession } from '@/features/auth/data-access/session-provider'
import { askLocationPermission } from '@/features/discover/data-access/use-location-fix'
import { useJoinRoom } from '@/features/discover/data-access/use-join-room'
import { PresetIcon } from '@/features/ui/ui/preset-icon'
import { TsButton } from '@/features/ui/ui/ts-button'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsSheet } from '@/features/ui/ui/ts-sheet'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapLight, tapSelection, tapSuccess } from '@/features/ui/util/haptics'
import { TS } from '@/features/ui/util/ts-colors'
import { roomTitle } from '@/features/ui/util/poster-look'

/** About how tall the sheet is above the tab bar; the map centres the room in the space above it. */
export const PRESET_SHEET_HEIGHT = 430

const CHOICES: { label: string; line: string; preset: Preset }[] = [
  { label: 'Ghost', line: 'Counted only. Nobody sees you.', preset: 'ghost' },
  { label: 'Social', line: 'Tokens, hold time, conviction. Waves on.', preset: 'social' },
  { label: 'Open', line: 'Social plus .skr name and meet point.', preset: 'open' },
]

type OptionProps = {
  disabled: boolean
  label: string
  line: string
  onPress: () => void
  preset: Preset
  selected: boolean
}

/** One preset as a large selectable row: the picked one has a jade edge, a jade tint and a filled radio dot. */
function Option({ disabled, label, line, onPress, preset, selected }: OptionProps) {
  return (
    <TsPressScale
      accessibilityLabel={`${label}. ${line}`}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        alignItems: 'center',
        backgroundColor: selected ? TS.accentSoft : TS.surface,
        borderColor: selected ? TS.accent : TS.line,
        borderRadius: 16,
        borderWidth: 1,
        flexDirection: 'row',
        gap: 12,
        minHeight: 64,
        opacity: disabled ? 0.4 : 1,
        paddingHorizontal: 16,
        paddingVertical: 10,
      }}
    >
      <PresetIcon onTint={selected} preset={preset} selected={selected} tile={40} />
      <View style={{ flex: 1 }}>
        <TsText variant="rowTitle">{label}</TsText>
        <TsText variant="meta">{line}</TsText>
      </View>
      <View
        style={{
          alignItems: 'center',
          borderColor: selected ? TS.accent : TS.fill2,
          borderRadius: 11,
          borderWidth: 2,
          height: 22,
          justifyContent: 'center',
          width: 22,
        }}
      >
        {selected ? <View style={{ backgroundColor: TS.accent, borderRadius: 5, height: 10, width: 10 }} /> : null}
      </View>
    </TsPressScale>
  )
}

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
  const picked = CHOICES.find((c) => c.preset === preset) ?? CHOICES[0]

  return (
    <TsSheet closeDisabled={busy} onClose={onClose} subtitle={roomTitle(room)} title="Join as…">
      <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
        {CHOICES.map((c) => (
          <Option
            disabled={busy}
            key={c.preset}
            label={c.label}
            line={c.line}
            onPress={() => {
              if (c.preset !== preset) tapSelection()
              setPreset(c.preset)
            }}
            preset={c.preset}
            selected={c.preset === preset}
          />
        ))}
      </View>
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
          label={join.isPending ? 'Checking location…' : `Join as ${picked.label}`}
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
