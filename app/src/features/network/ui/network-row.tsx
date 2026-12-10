import { avatarSvg, type NetworkPerson } from '@tailseek/sdk'
import { Pressable, View } from 'react-native'
import { SvgXml } from 'react-native-svg'

import { ellipsify } from '@/features/core/util/ellipsify'
import { useOpenProfile } from '@/features/network/data-access/use-open-profile'
import { metLine } from '@/features/network/util/met-line'
import { VerifiedSeal } from '@/features/pixel/ui/pixel-art'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'

/** One person of your network: avatar, name, seal and where you last met. A tap opens the profile. 64 dp tall; the parent gives the side padding. */
export function NetworkRow({ person }: { person: NetworkPerson }) {
  const name = person.skrName ?? ellipsify(person.address, 4)
  const line = metLine(person)
  const openProfile = useOpenProfile()
  return (
    <Pressable
      accessibilityHint="Opens the profile"
      accessibilityLabel={`${name}${person.verified ? ', verified Seeker' : ''}. ${line}`}
      accessibilityRole="button"
      className="flex-row items-center gap-3 py-3"
      onPress={() => openProfile(person.address)}
    >
      <SvgXml height={40} width={40} xml={avatarSvg(person.address)} />
      <View className="flex-1 gap-0.5">
        <View className="flex-row items-center gap-2">
          <PixelText numberOfLines={1} style={{ flexShrink: 1 }}>
            {name}
          </PixelText>
          {person.verified ? <VerifiedSeal /> : null}
        </View>
        <PixelText numberOfLines={1} variant="small">
          {line}
        </PixelText>
      </View>
    </Pressable>
  )
}

/** The hairline between two network rows, as in `PixelMenu`. */
export function NetworkSeparator() {
  return <View style={{ backgroundColor: PX.edge, height: 1 }} />
}
