import { View } from 'react-native'
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated'

import { type ChatRow, clockTime } from '@/features/dm/util/dm-thread'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapLight } from '@/features/ui/util/haptics'
import { TS } from '@/features/ui/util/ts-colors'

const ROUND = 20
/** The corner on the sender's side where bubbles of a group meet, and the tail of the last one. */
const TIGHT = 6

type Props = {
  /** It came in after the thread opened: it fades and rises in. */
  fresh: boolean
  /** The other person, for screen readers. */
  name: string
  onRetry: () => void
  row: ChatRow
}

/**
 * One message of a thread: yours black at the right, theirs white with a hairline at the left. A day label above the
 * first of a day, the time under the last of a group. Pending shows faded and failed in red with the retry line; the
 * box keeps its size through both, so nothing moves when a message is confirmed.
 */
export function DmBubble({ fresh, name, onRetry, row }: Props) {
  const reduce = useReducedMotion()
  const { mine, status } = row
  const failed = status === 'failed'
  const footer = failed
    ? 'Not sent · Tap to retry'
    : row.groupEnd
      ? status === 'pending'
        ? 'Sending…'
        : clockTime(row.at)
      : null
  const bubble = (
    <View
      style={{
        backgroundColor: failed ? TS.downSoft : mine ? TS.text : TS.surface,
        borderBottomLeftRadius: mine ? ROUND : TIGHT,
        borderBottomRightRadius: mine ? TIGHT : ROUND,
        borderColor: mine ? 'transparent' : TS.line,
        borderTopLeftRadius: !mine && !row.groupStart ? TIGHT : ROUND,
        borderTopRightRadius: mine && !row.groupStart ? TIGHT : ROUND,
        borderWidth: 1,
        opacity: status === 'pending' ? 0.5 : 1,
        paddingHorizontal: 14,
        paddingVertical: 8,
      }}
    >
      <TsText style={{ color: failed ? TS.down : mine ? TS.surface : TS.text }}>{row.text}</TsText>
    </View>
  )
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: row.groupStart ? 12 : 4 }}>
      {row.day ? (
        <TsText
          accessibilityRole="header"
          className="font-inter-medium text-center text-ts-text-3"
          style={{ paddingBottom: 4, paddingTop: 12 }}
          variant="meta"
        >
          {row.day}
        </TsText>
      ) : null}
      <Animated.View
        entering={fresh && !reduce ? FadeInDown.duration(220) : undefined}
        style={{ alignItems: mine ? 'flex-end' : 'flex-start' }}
      >
        {failed ? (
          <TsPressScale
            accessibilityHint="Sends it again"
            accessibilityLabel={`Not sent: ${row.text}`}
            accessibilityRole="button"
            onPress={() => {
              tapLight()
              onRetry()
            }}
            style={{ alignItems: 'flex-end', maxWidth: '80%' }}
          >
            {bubble}
          </TsPressScale>
        ) : (
          <View
            accessibilityLabel={`${mine ? 'You' : name}: ${row.text}${footer ? `. ${footer}` : ''}`}
            accessible
            style={{ maxWidth: '80%' }}
          >
            {bubble}
          </View>
        )}
        {footer ? (
          <TsText
            accessibilityElementsHidden
            importantForAccessibility="no"
            style={{ color: failed ? TS.down : TS.text3, fontSize: 12, lineHeight: 16, marginTop: 4 }}
          >
            {footer}
          </TsText>
        ) : null}
      </Animated.View>
    </View>
  )
}
