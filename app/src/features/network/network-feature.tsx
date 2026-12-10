import { useRouter } from 'expo-router'
import { FlatList } from 'react-native'

import { useNetwork } from '@/features/network/data-access/use-network'
import { NetworkRow, NetworkSeparator } from '@/features/network/ui/network-row'
import { NightSky } from '@/features/pixel/ui/night-sky'
import { PixelHeader } from '@/features/pixel/ui/pixel-header'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { GUTTER } from '@/features/pixel/util/pixel-layout'

/** Everyone in your network, newest first. Opened from See all on Me. */
export function NetworkFeature() {
  const router = useRouter()
  const { data, isError } = useNetwork()

  return (
    <NightSky>
      <PixelHeader onBack={() => router.back()} title="NETWORK" />
      <FlatList
        ItemSeparatorComponent={NetworkSeparator}
        ListEmptyComponent={
          <PixelText className="py-3" variant="small">
            {data ? 'Shake hands at a room to grow your network.' : isError ? "Network didn't load." : 'Loading…'}
          </PixelText>
        }
        contentContainerStyle={{ paddingBottom: 24, paddingHorizontal: GUTTER }}
        data={data?.people}
        keyExtractor={(person) => person.address}
        renderItem={({ item }) => <NetworkRow person={item} />}
      />
    </NightSky>
  )
}
