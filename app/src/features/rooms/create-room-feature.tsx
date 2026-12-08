import { useRouter } from 'expo-router'
import { useRef, useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useSession } from '@/features/auth/data-access/session-provider'
import { useLocationFix } from '@/features/discover/data-access/use-location-fix'
import { usePublishFix } from '@/features/discover/data-access/use-public-rooms'
import { NightSky } from '@/features/pixel/ui/night-sky'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelIcon } from '@/features/pixel/ui/pixel-art'
import { PixelToggle } from '@/features/pixel/ui/pixel-controls'
import { PixelField } from '@/features/pixel/ui/pixel-field'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'
import { useCreateRoom } from '@/features/rooms/data-access/use-create-room'

const NAME_MAX = 60
// ponytail: chips, not a slider, because there is no slider dependency; add one if 50 to 500 m needs finer steps.
const RADII = [50, 100, 200, 300, 500]

/** Name, radius and (for verified users) public or private; the circle is centred on where you stand. */
export function CreateRoomFeature() {
  const insets = useSafeAreaInsets()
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

  // isPending flips only after a render; a second tap in the same frame would make a second room.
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
      <View className="flex-row items-center gap-3 px-4 pb-3" style={{ paddingTop: insets.top + 16 }}>
        <Pressable
          accessibilityLabel="Back"
          accessibilityRole="button"
          accessibilityState={{ disabled: pending }}
          disabled={pending}
          hitSlop={12}
          onPress={() => router.back()}
        >
          <PixelIcon color={PX.cream} name="back" />
        </Pressable>
        <PixelText accessibilityRole="header" className="flex-1" variant="title">
          CREATE A ROOM
        </PixelText>
      </View>
      <ScrollView
        contentContainerStyle={{ gap: 16, padding: 16 }}
        keyboardShouldPersistTaps="handled"
        style={{ flex: 1 }}
      >
        <PixelField
          editable={!pending}
          label="NAME"
          maxLength={NAME_MAX}
          onChangeText={setName}
          placeholder="Friday meetup"
          value={name}
        />
        <View className="gap-2">
          <PixelText variant="label">{`RADIUS · ${radiusM} M`}</PixelText>
          <View accessibilityRole="radiogroup" className="flex-row flex-wrap gap-2">
            {RADII.map((r) => {
              const checked = r === radiusM
              return (
                <Pressable
                  accessibilityLabel={`${r} metres`}
                  accessibilityRole="radio"
                  accessibilityState={{ checked, disabled: pending }}
                  disabled={pending}
                  hitSlop={8}
                  key={r}
                  onPress={() => setRadiusM(r)}
                  style={{
                    backgroundColor: checked ? PX.raised : 'transparent',
                    borderColor: checked ? PX.magenta : PX.edge,
                    borderWidth: 2,
                    minWidth: 56,
                    paddingHorizontal: 10,
                    paddingVertical: 8,
                  }}
                >
                  <PixelText style={checked ? { color: PX.amber } : undefined} variant="label">
                    {`${r} M`}
                  </PixelText>
                </Pressable>
              )
            })}
          </View>
        </View>
        {verified ? (
          <View className="gap-1">
            <PixelToggle label="Public room" onChange={setPublic} value={isPublic} />
            <PixelText variant="small">Public rooms show on the map and in Explore.</PixelText>
          </View>
        ) : (
          <PixelText variant="small">Private rooms only: public rooms need a Seeker Genesis Token.</PixelText>
        )}
        <PixelText variant="small">The circle is centred on where you stand now. It closes after 12 hours.</PixelText>
        <PixelText accessibilityLiveRegion="polite" style={{ color: PX.coral }} variant="small">
          {create.errorMessage ?? ''}
        </PixelText>
      </ScrollView>
      <View style={{ padding: 12 }}>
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
