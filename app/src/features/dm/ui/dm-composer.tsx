import { DM_LIMITS } from '@tailseek/sdk'
import { type ReactNode, useState } from 'react'
import { TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { draftOf } from '@/features/dm/util/dm-thread'
import { useKeyboardOpen } from '@/features/ui/data-access/use-keyboard-open'
import { TsLineIcon } from '@/features/ui/ui/ts-line-icon'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapLight } from '@/features/ui/util/haptics'
import { TS } from '@/features/ui/util/ts-colors'

const LINE = 22
/** The counter shows for the last 100 characters. */
const COUNT_FROM = DM_LIMITS.maxChars - 100

/** The bar at the foot of a body that ends a thread: the composer, or a line when you cannot write. */
export function DmFooter({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets()
  const keyboard = useKeyboardOpen()
  return (
    <View
      style={{
        backgroundColor: TS.bg,
        borderTopColor: TS.line,
        borderTopWidth: 1,
        // The keyboard covers the gesture bar, so its inset goes while it is up.
        paddingBottom: (keyboard ? 0 : insets.bottom) + 8,
        paddingHorizontal: 12,
        paddingTop: 8,
      }}
    >
      {children}
    </View>
  )
}

/**
 * A multiline field that grows to five lines and a round send button, jade when the trimmed text can go. Sending
 * clears the field at once; the message shows in the thread as pending.
 */
export function DmComposer({ onSend }: { onSend: (text: string) => void }) {
  const [draft, setDraft] = useState('')
  const { length, ok, text } = draftOf(draft, DM_LIMITS.maxChars)
  return (
    <DmFooter>
      <View style={{ alignItems: 'flex-end', flexDirection: 'row', gap: 8 }}>
        <TextInput
          accessibilityLabel="Message"
          className="font-inter text-[15px] text-ts-text"
          cursorColor={TS.accent}
          multiline
          onChangeText={setDraft}
          placeholder="Message"
          placeholderTextColor={TS.text3}
          selectionColor={TS.accentSoft}
          style={{
            backgroundColor: TS.surface,
            borderColor: TS.line,
            borderRadius: 20,
            borderWidth: 1,
            flex: 1,
            lineHeight: LINE,
            // Five lines, the padding and the border; it scrolls inside after that.
            maxHeight: LINE * 5 + 18,
            minHeight: 40,
            paddingHorizontal: 16,
            paddingVertical: 8,
            textAlignVertical: 'top',
          }}
          value={draft}
        />
        <TsPressScale
          accessibilityLabel="Send"
          accessibilityRole="button"
          accessibilityState={{ disabled: !ok }}
          disabled={!ok}
          hitSlop={2}
          onPress={() => {
            tapLight()
            onSend(text)
            setDraft('')
          }}
          scale={0.9}
          style={{
            alignItems: 'center',
            backgroundColor: ok ? TS.accent : TS.fill2,
            borderRadius: 20,
            height: 40,
            justifyContent: 'center',
            width: 40,
          }}
        >
          <TsLineIcon color={ok ? TS.surface : TS.text3} name="send" size={20} strokeWidth={2.25} />
        </TsPressScale>
      </View>
      {length > COUNT_FROM ? (
        <TsText
          accessibilityLiveRegion="polite"
          style={{ color: length > DM_LIMITS.maxChars ? TS.down : TS.text3, marginRight: 48, marginTop: 4 }}
          className="text-right"
          variant="meta"
        >
          {`${length} / ${DM_LIMITS.maxChars}`}
        </TsText>
      ) : null}
    </DmFooter>
  )
}
