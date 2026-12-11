import { useRouter } from 'expo-router'

import { TsScreen } from '@/features/ui/ui/ts-screen'
import { TsState } from '@/features/ui/ui/ts-state'

export default function NotFound() {
  const router = useRouter()
  return (
    <TsScreen>
      <TsState
        actionLabel="Back to map"
        kind="empty"
        onAction={() => router.replace('/')}
        text="This link goes nowhere in Tailseek."
        title="Nothing here"
      />
    </TsScreen>
  )
}
