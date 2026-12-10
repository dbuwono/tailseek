import type { JoinResponse, RoomWave } from '@tailseek/sdk'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { TextInput, View } from 'react-native'

import { useSession } from '@/features/auth/data-access/session-provider'
import { DangerButton } from '@/features/safety/ui/danger-button'
import {
  cleanReason,
  reasonLength,
  reasonValid,
  REASON_MAX,
  withoutMember,
  withoutWavesWith,
} from '@/features/safety/util/safety'
import { TsButton } from '@/features/ui/ui/ts-button'
import { TsText } from '@/features/ui/ui/ts-text'
import { TS, TS_CARD_SHADOW } from '@/features/ui/util/ts-colors'

type Step = 'idle' | 'report' | 'block'

type Props = {
  address: string
  name: string
  onBlocked: () => void
  /** Tells the card a form is open, so it can hide what sits above it. */
  onOpen?: (open: boolean) => void
  roomId: string
}

/** Report and Block for one member, with the report form and the block confirmation shown in place. */
export function SafetyActions({ address, name, onBlocked, onOpen, roomId }: Props) {
  const client = useQueryClient()
  const { authFetch, session } = useSession()
  const [step, setStepState] = useState<Step>('idle')
  const setStep = (next: Step) => {
    setStepState(next)
    onOpen?.(next !== 'idle')
  }
  const [reason, setReason] = useState('')
  const report = useMutation({
    mutationFn: () => authFetch('/reports', { body: { address, reason: cleanReason(reason), roomId } }),
    onSuccess: () => {
      setReason('')
      setStep('idle')
    },
  })
  const block = useMutation({
    mutationFn: () => authFetch('/blocks', { body: { address } }),
    onSuccess: () => {
      const me = session?.address ?? ''
      client.setQueryData<JoinResponse>(['room', roomId], (prev) => prev && withoutMember(prev, address))
      client.setQueryData<RoomWave[]>(['waves', roomId], (prev) => prev && withoutWavesWith(prev, me, address))
      onBlocked()
    },
  })
  if (address === session?.address) return null
  const open = (next: 'report' | 'block') => {
    report.reset()
    block.reset()
    setStep(next)
  }
  const over = reasonLength(reason) > REASON_MAX
  return (
    <View style={{ gap: 8 }}>
      {step === 'idle' ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <TsButton label="Report" onPress={() => open('report')} small variant="secondary" />
          </View>
          <View style={{ flex: 1 }}>
            <TsButton label="Block" onPress={() => open('block')} small variant="secondary" />
          </View>
        </View>
      ) : null}
      {step === 'report' ? (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <TsText className="font-inter-semibold" variant="meta">{`Report ${name}`}</TsText>
            <TsText
              className="font-inter-medium"
              style={{ color: over ? TS.down : TS.text3 }}
              variant="meta"
            >{`${reasonLength(reason)}/${REASON_MAX}`}</TsText>
          </View>
          <TextInput
            accessibilityLabel="What happened?"
            className="font-inter text-[15px] text-ts-text"
            cursorColor={TS.accent}
            multiline
            numberOfLines={5}
            onChangeText={setReason}
            placeholder="What happened?"
            placeholderTextColor={TS.text3}
            selectionColor={TS.accentSoft}
            style={{
              backgroundColor: TS.surface,
              borderColor: over ? TS.down : TS.line,
              borderRadius: 14,
              borderWidth: 1,
              boxShadow: TS_CARD_SHADOW,
              minHeight: 112,
              paddingHorizontal: 16,
              paddingVertical: 12,
              textAlignVertical: 'top',
            }}
            value={reason}
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <TsButton
                disabled={!reasonValid(reason) || report.isPending}
                label={report.isPending ? 'Sending…' : 'Send report'}
                onPress={() => report.mutate()}
                small
              />
            </View>
            <View style={{ flex: 1 }}>
              <TsButton label="Cancel" onPress={() => setStep('idle')} small variant="secondary" />
            </View>
          </View>
        </View>
      ) : null}
      {step === 'block' ? (
        <View style={{ gap: 8 }}>
          <TsText variant="rowTitle">{`Block ${name}?`}</TsText>
          <TsText className="text-ts-text-2">{"You won't see each other again."}</TsText>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <DangerButton
                busy={block.isPending}
                busyLabel="Blocking…"
                label="Block"
                onPress={() => block.mutate()}
                small
              />
            </View>
            <View style={{ flex: 1 }}>
              <TsButton label="Cancel" onPress={() => setStep('idle')} small variant="secondary" />
            </View>
          </View>
        </View>
      ) : null}
      <View accessibilityLiveRegion="polite">
        {report.isSuccess ? <TsText variant="meta">Report sent.</TsText> : null}
        {report.isError ? (
          <TsText style={{ color: TS.down }} variant="meta">
            Send failed. Try again.
          </TsText>
        ) : null}
        {block.isError ? (
          <TsText style={{ color: TS.down }} variant="meta">
            Block failed. Try again.
          </TsText>
        ) : null}
      </View>
    </View>
  )
}
