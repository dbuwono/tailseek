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

type Props = { address: string; name: string; onBlocked: () => void; roomId: string }

/** REPORT and BLOCK for one member, with the report form and the block confirmation shown in place. */
export function SafetyActions({ address, name, onBlocked, roomId }: Props) {
  const client = useQueryClient()
  const { authFetch, session } = useSession()
  const [step, setStep] = useState<'idle' | 'report' | 'block'>('idle')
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
          <PixelButton label="REPORT" onPress={() => open('report')} variant="ghost" />
          <PixelButton label="BLOCK" onPress={() => open('block')} variant="ghost" />
        </View>
      ) : null}
      {step === 'report' ? (
        <View className="gap-2">
          <PixelPanel edge={PX.edge} fill={PX.sunk}>
            <TextInput
              accessibilityLabel="What happened?"
              className="px-3 py-2 font-body text-[15px] text-px-cream"
              cursorColor={PX.amber}
              multiline
              numberOfLines={5}
              onChangeText={setReason}
              placeholder="Tell us what is wrong"
              placeholderTextColor={PX.dim}
              selectionColor={PX.amber}
              style={{ minHeight: 112, textAlignVertical: 'top' }}
              value={reason}
            />
          </PixelPanel>
          <PixelText
            accessibilityLiveRegion="polite"
            style={reasonLength(reason) > REASON_MAX ? { color: PX.coral } : undefined}
            variant="small"
          >{`${reasonLength(reason)}/${REASON_MAX}`}</PixelText>
          <View className="flex-row gap-2">
            <PixelButton
              disabled={!reasonValid(reason)}
              label="SEND REPORT"
              loading={report.isPending}
              onPress={() => report.mutate()}
            />
            <PixelButton label="CANCEL" onPress={() => setStep('idle')} variant="secondary" />
          </View>
        </View>
      ) : null}
      {step === 'block' ? (
        <View className="gap-2">
          <PixelText>{`Block ${name}? You stop seeing each other. This cannot be undone.`}</PixelText>
          <View className="flex-row gap-2">
            <PixelButton label="BLOCK" loading={block.isPending} onPress={() => block.mutate()} variant="danger" />
            <PixelButton label="CANCEL" onPress={() => setStep('idle')} variant="secondary" />
          </View>
        </View>
      ) : null}
      <View accessibilityLiveRegion="polite">
        {report.isSuccess ? <PixelText variant="small">Thanks. We got your report.</PixelText> : null}
        {report.isError ? <PixelText variant="small">Could not send the report. Try again.</PixelText> : null}
        {block.isError ? <PixelText variant="small">Could not block. Try again.</PixelText> : null}
      </View>
    </View>
  )
}
