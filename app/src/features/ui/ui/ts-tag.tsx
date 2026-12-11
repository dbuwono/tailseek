import { View } from 'react-native'

import { TsText } from '@/features/ui/ui/ts-text'
import { TS } from '@/features/ui/util/ts-colors'

const TONES = {
  accent: { bg: TS.accentSoft, text: TS.accentInk },
  down: { bg: TS.downSoft, text: TS.down },
  neutral: { bg: TS.fill, text: TS.text2 },
  up: { bg: TS.upSoft, text: TS.up },
} as const

export function TsTag({ label, tone }: { label: string; tone: keyof typeof TONES | 'outline' }) {
  const outline = tone === 'outline'
  return (
    <View
      style={{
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
