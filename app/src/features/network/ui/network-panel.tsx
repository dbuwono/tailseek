import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback } from 'react'
import { View } from 'react-native'

import { useNetwork } from '@/features/network/data-access/use-network'
import { NetworkRow } from '@/features/network/ui/network-row'
import { TsSectionHeader } from '@/features/ui/ui/ts-section-header'
import { TsSectionLink } from '@/features/ui/ui/ts-section-link'
import { TsText } from '@/features/ui/ui/ts-text'
import { TS_GUTTER } from '@/features/ui/util/ts-colors'

const SHOWN = 3

/** The Network section on Me: the count, the newest three people, and See all when there are more. */
export function NetworkPanel() {
  const router = useRouter()
  const { data, isError, refetch } = useNetwork()
  // A handshake made in a room shows up when you come back to Me.
  useFocusEffect(
    useCallback(() => {
      void refetch()
    }, [refetch]),
  )
  const people = data?.people ?? []
  const shown = people.slice(0, SHOWN)
  const note = !data
    ? isError
      ? "Network didn't load."
      : 'Loading…'
    : people.length === 0
      ? 'Shake hands at a room to grow your network.'
      : null

  return (
    <View>
      <View style={{ alignItems: 'flex-end', flexDirection: 'row' }}>
        <View style={{ flex: 1 }}>
          <TsSectionHeader secondary={people.length > 0 ? String(people.length) : undefined} title="Network" />
        </View>
        {people.length > SHOWN ? (
          <View style={{ paddingBottom: 10, paddingHorizontal: TS_GUTTER }}>
            <TsSectionLink accessibilityLabel="See all of your network" onPress={() => router.push('/me/network')} />
          </View>
        ) : null}
      </View>
      {note ? (
        <TsText accessibilityLiveRegion="polite" className="text-ts-text-2" style={{ paddingHorizontal: TS_GUTTER }}>
          {note}
        </TsText>
      ) : null}
      {shown.map((person, i) => (
        <NetworkRow key={person.address} last={i === shown.length - 1} person={person} />
      ))}
    </View>
  )
}
