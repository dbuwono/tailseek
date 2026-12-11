import { View } from 'react-native'

import { TS } from '@/features/ui/util/ts-colors'

export function TsDivider({ inset = 0 }: { inset?: number }) {
  return <View style={{ backgroundColor: TS.line, height: 1, marginLeft: inset }} />
}
