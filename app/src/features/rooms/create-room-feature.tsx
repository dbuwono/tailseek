import { ROOM_LIMITS } from '@tailseek/sdk'
import { useRouter } from 'expo-router'
import { useRef, useState } from 'react'
import { ScrollView, View } from 'react-native'

import { useSession } from '@/features/auth/data-access/session-provider'
import { useLocationFix } from '@/features/discover/data-access/use-location-fix'
import { usePublishFix } from '@/features/discover/data-access/use-public-rooms'
import { NightSky } from '@/features/pixel/ui/night-sky'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelOption, PixelToggle } from '@/features/pixel/ui/pixel-controls'
import { PixelField } from '@/features/pixel/ui/pixel-field'
import { PixelHeader } from '@/features/pixel/ui/pixel-header'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'
import { GUTTER } from '@/features/pixel/util/pixel-layout'
import { useCreateRoom } from '@/features/rooms/data-access/use-create-room'

// ponytail: options, not a slider, because there is no slider dependency; add one if 50 to 500 m needs finer steps.
const RADII = [ROOM_LIMITS.minRadiusM, 100, 200, 300, ROOM_LIMITS.maxRadiusM]

/**
 * Name, radius and (for verified users) public or private; the circle is centred on where you stand. `sent` guards the
 * submit: `isPending` flips only after a render, so a second tap in the same frame would make a second room.
 */
export function CreateRoomFeature() {
  const router = useRouter()
  const { profile } = useSession()
  const loc = useLocationFix()
  usePublishFix(loc.fix, loc.accuracyM, loc.at)
  const create = useCreateRoom()
  const [name, setName] = useState('')
  const [radiusM, setRadiusM] = useState(100)
  const [isPublic, setPublic] = useState(false)
  const verified = profile?.verified === true
  const ready = loc.status === 'ready'
  const pending = create.isPending

  const sent = useRef(false)
  const submit = () => {
    if (sent.current) return
    sent.current = true
    create.mutate(
      { isPublic: verified && isPublic, name: name.trim(), radiusM },
      {
        onSettled: () => {
          sent.current = false
        },
      },
    )
  }

  return (
    <NightSky>
      <PixelHeader backDisabled={pending} onBack={() => router.back()} title="CREATE A ROOM" />
      <ScrollView
        contentContainerStyle={{ gap: 16, padding: GUTTER }}
        keyboardShouldPersistTaps="handled"
        style={{ flex: 1 }}
      >
        <PixelField
          editable={!pending}
          label="NAME"
          maxLength={ROOM_LIMITS.maxNameLength}
          onChangeText={setName}
          placeholder="Friday meetup"
          value={name}
        />
        <View className="gap-2">
          <PixelText variant="label">{`RADIUS · ${radiusM} M`}</PixelText>
          <View accessibilityRole="radiogroup" className="flex-row gap-2">
            {RADII.map((r) => (
              <PixelOption
                accessibilityLabel={`${r} metres`}
                disabled={pending}
                fill
                key={r}
                label={`${r}`}
                onPress={() => setRadiusM(r)}
                selected={r === radiusM}
              />
            ))}
          </View>
        </View>
        {verified ? (
          <View className="gap-1">
            <PixelToggle label="Public room" onChange={setPublic} value={isPublic} />
            <PixelText variant="small">Shown on the map and in Explore.</PixelText>
          </View>
        ) : (
          <PixelText variant="small">Public rooms need a Seeker Genesis Token.</PixelText>
        )}
        <PixelText variant="small">Centred on you. Closes in 12 hours.</PixelText>
        <PixelText accessibilityLiveRegion="polite" style={{ color: PX.coral }} variant="small">
          {create.errorMessage ?? ''}
        </PixelText>
      </ScrollView>
      <View style={{ paddingHorizontal: GUTTER, paddingVertical: 12 }}>
        {ready ? (
          <PixelButton
            disabled={pending || name.trim().length === 0}
            label={pending ? 'CREATING…' : 'CREATE ROOM'}
            onPress={submit}
          />
        ) : loc.status === 'needs' || loc.status === 'blocked' ? (
          <PixelButton label={loc.status === 'blocked' ? 'OPEN SETTINGS' : 'ALLOW LOCATION'} onPress={loc.ask} />
        ) : loc.status === 'error' ? (
          <PixelButton label="RETRY LOCATION" onPress={loc.refresh} />
        ) : (
          <PixelButton disabled label="Finding you…" />
        )}
      </View>
    </NightSky>
  )
}
