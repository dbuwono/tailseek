import { ROOM_LIMITS } from '@tailseek/sdk'
import { useRouter } from 'expo-router'
import { useRef, useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'

import { useSession } from '@/features/auth/data-access/session-provider'
import { useLocationFix } from '@/features/discover/data-access/use-location-fix'
import { usePublishFix } from '@/features/discover/data-access/use-public-rooms'
import { RadiusMap } from '@/features/discover/ui/radius-map'
import { useCreateRoom } from '@/features/rooms/data-access/use-create-room'
import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'
import { TsButton } from '@/features/ui/ui/ts-button'
import { TsField } from '@/features/ui/ui/ts-field'
import { TsHeader } from '@/features/ui/ui/ts-header'
import { TsLargeTitle } from '@/features/ui/ui/ts-large-title'
import { TsScreen } from '@/features/ui/ui/ts-screen'
import { TsSeal } from '@/features/ui/ui/ts-seal'
import { TsSwitch } from '@/features/ui/ui/ts-switch'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapLight, tapSelection, tapSuccess } from '@/features/ui/util/haptics'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

// ponytail: options, not a slider, because there is no slider dependency; add one if 50 to 500 m needs finer steps.
const RADII = [ROOM_LIMITS.minRadiusM, 100, 200, 300, ROOM_LIMITS.maxRadiusM]

type RadiusPickerProps = { disabled: boolean; onChange: (r: number) => void; value: number }

/**
 * The radius options in the look of `TsSegmented`, but as a radio group that says "100 metres": the kit's control is a
 * tab list and reads its short label.
 */
function RadiusPicker({ disabled, onChange, value }: RadiusPickerProps) {
  return (
    <View
      accessibilityLabel="Radius in metres"
      accessibilityRole="radiogroup"
      style={{
        backgroundColor: TS.fill,
        borderRadius: 12,
        flexDirection: 'row',
        height: 40,
        opacity: disabled ? 0.4 : 1,
        padding: 3,
      }}
    >
      {RADII.map((r) => {
        const on = r === value
        return (
          <Pressable
            accessibilityLabel={`${r} metres`}
            accessibilityRole="radio"
            accessibilityState={{ checked: on, disabled }}
            disabled={disabled}
            hitSlop={{ bottom: 5, top: 5 }}
            key={r}
            onPress={() => {
              if (!on) tapSelection()
              onChange(r)
            }}
            style={{
              alignItems: 'center',
              backgroundColor: on ? TS.surface : undefined,
              borderRadius: 9,
              boxShadow: on ? '0 1px 3px rgba(10,11,13,0.1)' : undefined,
              flex: 1,
              justifyContent: 'center',
            }}
          >
            <TsText
              className={on ? 'font-inter-semibold' : 'font-inter-medium text-ts-text-2'}
              numberOfLines={1}
              style={{ fontSize: 14, lineHeight: 20 }}
            >
              {`${r} m`}
            </TsText>
          </Pressable>
        )
      })}
    </View>
  )
}

/** Code points, as the backend counts `ROOM_LIMITS.maxDescriptionLength`; an emoji is one, not two. */
const points = (text: string) => [...text].length

/**
 * Name, an optional about, radius and (for verified users) public or private; the circle is centred on where you
 * stand, and the mini map shows it. `sent` guards the submit: `isPending` flips only after a render, so a second tap in
 * the same frame would make a second room.
 */
export function CreateRoomFeature() {
  const router = useRouter()
  const tabBarSpace = useTabBarSpace()
  const { profile } = useSession()
  const loc = useLocationFix()
  usePublishFix(loc.fix, loc.accuracyM, loc.at)
  const create = useCreateRoom()
  const [name, setName] = useState('')
  const [about, setAbout] = useState('')
  const [radiusM, setRadiusM] = useState(100)
  const [isPublic, setPublic] = useState(false)
  const verified = profile?.verified === true
  const ready = loc.status === 'ready'
  const pending = create.isPending

  const sent = useRef(false)
  const submit = () => {
    if (sent.current) return
    sent.current = true
    tapLight()
    create.mutate(
      { description: about.trim() || undefined, isPublic: verified && isPublic, name: name.trim(), radiusM },
      {
        onSettled: () => {
          sent.current = false
        },
        onSuccess: tapSuccess,
      },
    )
  }

  return (
    <TsScreen>
      <TsHeader backDisabled={pending} onBack={() => router.back()} />
      <ScrollView keyboardShouldPersistTaps="handled" style={{ flex: 1 }}>
        <TsLargeTitle subtitle="Centred on you. Closes in 12 hours." title="Create a room" />
        <View style={{ gap: 24, paddingBottom: 24, paddingHorizontal: TS_GUTTER, paddingTop: 8 }}>
          <TsField
            editable={!pending}
            hint={`${name.length} / ${ROOM_LIMITS.maxNameLength}`}
            label="Name"
            maxLength={ROOM_LIMITS.maxNameLength}
            onChangeText={setName}
            placeholder="Friday meetup"
            value={name}
          />
          <TsField
            editable={!pending}
            hint={`${points(about)} / ${ROOM_LIMITS.maxDescriptionLength}`}
            label="About"
            multiline
            onChangeText={(text) =>
              setAbout(
                points(text) > ROOM_LIMITS.maxDescriptionLength
                  ? [...text].slice(0, ROOM_LIMITS.maxDescriptionLength).join('')
                  : text,
              )
            }
            placeholder="What's happening, who should come"
            value={about}
          />
          <View style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <TsText className="font-inter-semibold" variant="meta">
                Radius
              </TsText>
              <TsText className="font-inter-semibold text-ts-text" variant="meta">{`${radiusM} m`}</TsText>
            </View>
            {/* The picker above the map: it is in view on the first screen, and the map scrolls under the button. */}
            <RadiusPicker disabled={pending} onChange={setRadiusM} value={radiusM} />
            <View style={{ marginTop: 4 }}>
              <RadiusMap fix={loc.fix ?? null} radiusM={radiusM} />
            </View>
          </View>
          <View style={{ gap: 8 }}>
            <TsSwitch
              boxed
              disabled={!verified || pending}
              label="Public room"
              onChange={(v) => {
                tapSelection()
                setPublic(v)
              }}
              subtitle="Shown on the map and in Explore."
              value={verified && isPublic}
            />
            {verified ? null : (
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
                <TsSeal />
                <TsText variant="meta">Public rooms need a Seeker Genesis Token.</TsText>
              </View>
            )}
          </View>
          {/* Always mounted, so screen readers hear the message when it arrives. */}
          <TsText accessibilityLiveRegion="polite" style={{ color: TS.down, marginTop: -8 }} variant="meta">
            {create.errorMessage ?? ''}
          </TsText>
        </View>
      </ScrollView>
      <View style={{ paddingBottom: tabBarSpace, paddingHorizontal: TS_GUTTER, paddingTop: 12 }}>
        {ready ? (
          <TsButton
            disabled={pending || name.trim().length === 0}
            label={pending ? 'Creating…' : 'Start room'}
            onPress={submit}
          />
        ) : loc.status === 'needs' || loc.status === 'blocked' ? (
          <TsButton label={loc.status === 'blocked' ? 'Open settings' : 'Allow location'} onPress={loc.ask} />
        ) : loc.status === 'error' ? (
          <TsButton label="Retry location" onPress={loc.refresh} />
        ) : (
          <TsButton disabled label="Finding you…" />
        )}
      </View>
    </TsScreen>
  )
}
