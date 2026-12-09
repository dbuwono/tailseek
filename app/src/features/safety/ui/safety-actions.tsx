import type { JoinResponse, RoomWave } from '@tailseek/sdk'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { TextInput, View } from 'react-native'

import { useSession } from '@/features/auth/data-access/session-provider'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'
import {
  cleanReason,
  reasonLength,
  reasonValid,
  REASON_MAX,
  withoutMember,
  withoutWavesWith,
} from '@/features/safety/util/safety'

type Step = 'idle' | 'report' | 'block'

type Props = {
  address: string
  name: string
  onBlocked: () => void
  /** Tells the card a form is open, so it can hide what sits above it. */
  onOpen?: (open: boolean) => void
  roomId: string
}

/** REPORT and BLOCK for one member, with the report form and the block confirmation shown in place. */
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
  return (
    <View className="gap-2">
      {step === 'idle' ? (
        <View className="flex-row gap-2">
          <PixelButton fill label="REPORT" onPress={() => open('report')} variant="ghost" />
          <PixelButton fill label="BLOCK" onPress={() => open('block')} variant="ghost" />
        </View>
      ) : null}
      {step === 'report' ? (
        <View className="gap-2">
          <PixelText variant="label">{`REPORT ${name}`.toUpperCase()}</PixelText>
          <PixelPanel edge={PX.edge} fill={PX.sunk}>
            <TextInput
              accessibilityLabel="What happened?"
              className="px-3 py-2 font-body text-[15px] text-px-cream"
              cursorColor={PX.amber}
              multiline
              numberOfLines={5}
              onChangeText={setReason}
              placeholder="What happened?"
              placeholderTextColor={PX.dim}
              selectionColor={PX.amber}
              style={{ minHeight: 112, textAlignVertical: 'top' }}
              value={reason}
            />
          </PixelPanel>
          <PixelText
            className="text-right"
            style={reasonLength(reason) > REASON_MAX ? { color: PX.coral } : undefined}
            variant="small"
          >{`${reasonLength(reason)}/${REASON_MAX}`}</PixelText>
          <View className="flex-row gap-2">
            <PixelButton
              disabled={!reasonValid(reason)}
              fill
              label="SEND REPORT"
              loading={report.isPending}
              onPress={() => report.mutate()}
            />
            <PixelButton fill label="CANCEL" onPress={() => setStep('idle')} variant="secondary" />
          </View>
        </View>
      ) : null}
      {step === 'block' ? (
        <View className="gap-2">
          <PixelText variant="label">{`BLOCK ${name}?`.toUpperCase()}</PixelText>
          <PixelText>{"You won't see each other again."}</PixelText>
          <View className="flex-row gap-2">
            <PixelButton fill label="BLOCK" loading={block.isPending} onPress={() => block.mutate()} variant="danger" />
            <PixelButton fill label="CANCEL" onPress={() => setStep('idle')} variant="secondary" />
          </View>
        </View>
      ) : null}
      <View accessibilityLiveRegion="polite">
        {report.isSuccess ? <PixelText variant="small">Report sent.</PixelText> : null}
        {report.isError ? <PixelText variant="small">Send failed. Try again.</PixelText> : null}
        {block.isError ? <PixelText variant="small">Block failed. Try again.</PixelText> : null}
      </View>
    </View>
  )
}
