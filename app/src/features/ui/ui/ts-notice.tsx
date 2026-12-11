import Animated, { FadeInDown } from 'react-native-reanimated'

import { TsText } from '@/features/ui/ui/ts-text'
import { TS } from '@/features/ui/util/ts-colors'

type TsNoticeProps = {
  text: string
  title?: string
  tone?: 'danger' | 'info'
}

export function TsNotice({ text, title, tone = 'danger' }: TsNoticeProps) {
  const danger = tone === 'danger'
  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      entering={FadeInDown.springify().damping(18)}
      style={{
        backgroundColor: danger ? TS.downSoft : TS.fill,
        borderRadius: 16,
        gap: 2,
        paddingHorizontal: 16,
        paddingVertical: 12,
      }}
    >
      {title ? (
        <TsText style={{ color: danger ? TS.down : TS.text, fontSize: 15 }} variant="rowTitle">
          {title}
        </TsText>
      ) : null}
      <TsText style={{ fontSize: 14, lineHeight: 20 }}>{text}</TsText>
    </Animated.View>
  )
}
