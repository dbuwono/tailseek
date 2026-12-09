import { useRouter } from 'expo-router'
import { View } from 'react-native'

import { NightSky } from '@/features/pixel/ui/night-sky'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { TaliSays } from '@/features/pixel/ui/pixel-toast'

export default function NotFound() {
  const router = useRouter()
  return (
    <NightSky>
      <View className="flex-1 items-center justify-center gap-4 p-6">
        <TaliSays text="Nothing here." />
        <PixelButton label="BACK TO MAP" onPress={() => router.replace('/')} />
      </View>
    </NightSky>
  )
}
