import { useRouter } from 'expo-router'
import { SectionList } from 'react-native'
import Animated, { FadeIn } from 'react-native-reanimated'

import { useNetwork } from '@/features/network/data-access/use-network'
import { NetworkRow } from '@/features/network/ui/network-row'
import { networkSections } from '@/features/network/util/met-line'
import { useTabBarSpace } from '@/features/ui/data-access/use-tab-bar-space'
import { TsHeader } from '@/features/ui/ui/ts-header'
import { TsLargeTitle } from '@/features/ui/ui/ts-large-title'
import { TsScreen } from '@/features/ui/ui/ts-screen'
import { TsSectionHeader } from '@/features/ui/ui/ts-section-header'
import { TsBone, TsSkeleton, TsSkeletonHeading, TsSkeletonRows } from '@/features/ui/ui/ts-skeleton'
import { TsState } from '@/features/ui/ui/ts-state'

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Everyone in your network under headings by when you last met, newest first. Opened from See all on Me. */
export function NetworkFeature() {
  const router = useRouter()
  const tabBarSpace = useTabBarSpace()
  const { data, isError, refetch } = useNetwork()
  const people = data?.people ?? []
  const handshakes = people.reduce((n, p) => n + p.handshakes.length, 0)

  return (
    <TsScreen bottom={false}>
      <TsHeader onBack={() => router.back()} />
      <TsLargeTitle
        subtitle={
          people.length > 0
            ? `${count(people.length, 'person', 'people')} · ${count(handshakes, 'handshake', 'handshakes')}`
            : null
        }
        title="Network"
      />
      {/* One fade for the whole list when it first shows; rows that scroll in later stand still. */}
      <Animated.View entering={FadeIn.duration(220)} key={data ? 'list' : 'state'} style={{ flex: 1 }}>
        <SectionList
          ListEmptyComponent={
            data ? (
              <TsState kind="empty" text="Shake hands at a room to grow your network." title="Nobody yet" />
            ) : isError ? (
              <TsState kind="error" onRetry={() => void refetch()} text="Network didn't load." />
            ) : (
              <TsSkeleton label="Loading network">
                <TsSkeletonHeading />
                <TsSkeletonRows height={64} leading={44} trailing={<TsBone size={40} />} />
              </TsSkeleton>
            )
          }
          contentContainerStyle={{ flexGrow: 1, paddingBottom: tabBarSpace }}
          keyExtractor={(person) => person.address}
          renderItem={({ index, item, section }) => (
            <NetworkRow last={index === section.data.length - 1} person={item} />
          )}
          renderSectionHeader={({ section }) => (
            <TsSectionHeader secondary={count(section.data.length, 'person', 'people')} title={section.title} />
          )}
          sections={networkSections(people)}
          stickySectionHeadersEnabled={false}
        />
      </Animated.View>
    </TsScreen>
  )
}
