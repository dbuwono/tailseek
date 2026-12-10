import { View } from 'react-native'

import { TS } from '@/features/ui/util/ts-colors'

/** A hairline between rows: full width, or starting `inset` dp from the left to sit under the text of a row. */
export function TsDivider({ inset = 0 }: { inset?: number }) {
  return <View style={{ backgroundColor: TS.line, height: 1, marginLeft: inset }} />
}
