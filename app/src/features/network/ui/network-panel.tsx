import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback } from 'react'
import { View } from 'react-native'

import { useNetwork } from '@/features/network/data-access/use-network'
import { NetworkRow, NetworkSeparator } from '@/features/network/ui/network-row'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'

const SHOWN = 3

/** The NETWORK panel on Me: the count, the newest three people, and See all when there are more. */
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
  const note = !data
    ? isError
      ? "Network didn't load."
      : 'Loading…'
    : people.length === 0
      ? 'Shake hands at a room to grow your network.'
      : null

  return (
    <PixelPanel>
      <View className="flex-row items-center gap-3 p-3">
        <View className="flex-1 gap-1">
          <PixelText variant="label">{people.length > 0 ? `NETWORK · ${people.length}` : 'NETWORK'}</PixelText>
          {note ? <PixelText variant="small">{note}</PixelText> : null}
        </View>
        {people.length > SHOWN ? (
          <PixelButton
            accessibilityLabel="See all of your network"
            label="SEE ALL"
            onPress={() => router.push('/me/network')}
            size="sm"
            variant="secondary"
          />
        ) : null}
      </View>
      {people.slice(0, SHOWN).map((person) => (
        <View className="px-3" key={person.address}>
          <NetworkSeparator />
          <NetworkRow person={person} />
        </View>
      ))}
    </PixelPanel>
  )
}
