import { View } from 'react-native'

import { TsText } from '@/features/ui/ui/ts-text'
import { TS } from '@/features/ui/util/ts-colors'

const TONES = {
  down: { bg: TS.downSoft, text: TS.down },
  ice: { bg: TS.iceSoft, text: TS.accent },
  neutral: { bg: TS.fill, text: TS.text2 },
  up: { bg: TS.upSoft, text: TS.up },
} as const

/**
 * A small status pill. A tone gives a tinted fill with text in the tone's colour; `outline` is the 16 dp outlined tag
 * of a demo person ("DEMO").
 */
export function TsTag({ label, tone }: { label: string; tone: keyof typeof TONES | 'outline' }) {
  const outline = tone === 'outline'
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        backgroundColor: outline ? undefined : TONES[tone].bg,
        borderColor: TS.text3,
        borderRadius: 10,
        borderWidth: outline ? 1 : 0,
        height: outline ? 16 : 20,
        justifyContent: 'center',
        paddingHorizontal: outline ? 4 : 8,
      }}
    >
      <TsText
        className="font-inter-semibold"
        style={{
          color: outline ? TS.text2 : TONES[tone].text,
          fontSize: outline ? 10 : 11,
          letterSpacing: outline ? 0.4 : 0,
          lineHeight: 14,
        }}
      >
        {label}
      </TsText>
    </View>
  )
}
