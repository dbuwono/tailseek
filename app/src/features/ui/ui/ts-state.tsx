import { View } from 'react-native'

import { TsButton } from '@/features/ui/ui/ts-button'
import { TsText } from '@/features/ui/ui/ts-text'

type TsStateProps =
  | { kind: 'error'; onRetry: () => void; text: string }
  | { actionLabel?: string; kind: 'empty'; onAction?: () => void; text: string; title?: string }

/**
 * What a screen or a list shows in place of its content, centred in the room it gets (give the list
 * `contentContainerStyle={{ flexGrow: 1 }}`): `error` is a grey line with a Retry tile, and `empty` a heading, a grey
 * line and at most one primary button. Screen readers hear a change between them. A first load is a `TsSkeleton`.
 */
export function TsState(props: TsStateProps) {
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ alignItems: 'center', flex: 1, gap: 8, justifyContent: 'center', padding: 32 }}
    >
      {props.kind === 'empty' && props.title ? (
        <TsText className="text-center" variant="heading">
          {props.title}
        </TsText>
      ) : null}
      <TsText className="text-center text-ts-text-2">{props.text}</TsText>
      {props.kind === 'error' ? (
        <View style={{ marginTop: 8 }}>
          <TsButton label="Retry" onPress={props.onRetry} small variant="secondary" />
        </View>
      ) : null}
      {props.kind === 'empty' && props.actionLabel && props.onAction ? (
        <View style={{ marginTop: 12 }}>
          <TsButton label={props.actionLabel} onPress={props.onAction} />
        </View>
      ) : null}
    </View>
  )
}
