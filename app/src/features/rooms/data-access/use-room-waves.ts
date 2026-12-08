import type { Contact, RoomWave, RoomWavesResponse, WaveResponse } from '@tailseek/sdk'
import { type UseMutationResult, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { ApiError } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'
import type { SocketStatus } from '@/features/rooms/data-access/use-room-socket'
import {
  applyAccepted,
  incomingWaves,
  memberWaveState,
  type MemberWaveState,
  removeWave,
  takeNewlyAccepted,
  upsertWave,
} from '@/features/rooms/util/waves'

const TICK_MS = 30_000

/** The wave that was just accepted and who it is with. */
export type Meeting = { contact: Contact; waveId: string }

export type RoomWaves = {
  accept: UseMutationResult<void, Error, string>
  decline: UseMutationResult<void, Error, string>
  dismissMeeting: () => void
  incoming: RoomWave[]
  meeting: Meeting | null
  me: string
  stateOf: (address: string) => MemberWaveState
  wave: UseMutationResult<WaveResponse, Error, string>
  waves: RoomWave[]
}

/**
 * The waves of one room: `['waves', roomId]` is the source of truth, refetched whenever the socket opens, and the
 * socket writes `wave` and `wave_accepted` into it. A wave that turns accepted, by whatever path, buzzes once and
 * sets `meeting`; the waves already accepted when the list first loads do not. The cache is only edited once it holds the server's
 * list, so that first load is always the baseline.
 */
export function useRoomWaves(roomId: string, status: SocketStatus): RoomWaves {
  const client = useQueryClient()
  const { authFetch, session } = useSession()
  const me = session?.address ?? ''
  const key = useMemo(() => ['waves', roomId], [roomId])
  const query = useQuery<RoomWave[]>({
    enabled: !!session,
    queryFn: async () => (await authFetch<RoomWavesResponse>(`/rooms/${roomId}/waves`)).waves,
    queryKey: key,
  })
  const { data, refetch } = query
  const waves = useMemo(() => data ?? [], [data])

  useEffect(() => {
    if (status === 'open') void refetch()
  }, [status, refetch])

  const [meeting, setMeeting] = useState<Meeting | null>(null)
  const seenAccepted = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (!data) return
    if (seenAccepted.current === null) {
      seenAccepted.current = new Set()
      takeNewlyAccepted(data, seenAccepted.current)
      return
    }
    const fresh = takeNewlyAccepted(data, seenAccepted.current)
    const latest = fresh.find((w) => w.contact)
    if (!latest?.contact) return
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    setMeeting({ contact: latest.contact, waveId: latest.waveId })
  }, [data])

  const [firstSeen, setFirstSeen] = useState<Map<string, number>>(() => new Map())
  const [now, setNow] = useState(() => Date.now())
  const unseen = waves.filter((w) => !firstSeen.has(w.waveId))
  if (unseen.length > 0) {
    const t = query.dataUpdatedAt
    setFirstSeen(new Map([...firstSeen, ...unseen.map((w): [string, number] => [w.waveId, t])]))
  }
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), TICK_MS)
    return () => clearInterval(id)
  }, [])
  const incoming = useMemo(() => incomingWaves(waves, me, firstSeen, now), [waves, me, firstSeen, now])

  const stateOf = useCallback(
    (address: string) => memberWaveState(waves, me, address, firstSeen, now),
    [waves, me, firstSeen, now],
  )

  const edit = useCallback(
    (change: (prev: RoomWave[]) => RoomWave[]) => {
      const prev = client.getQueryData<RoomWave[]>(key)
      if (prev) client.setQueryData<RoomWave[]>(key, change(prev))
      else void client.invalidateQueries({ queryKey: key })
    },
    [client, key],
  )
  const wave = useMutation<WaveResponse, Error, string>({
    mutationFn: (to) => authFetch<WaveResponse>(`/rooms/${roomId}/waves`, { body: { to } }),
    onSuccess: (res, to) =>
      edit((prev) => upsertWave(prev, { contact: res.contact, from: me, status: res.status, to, waveId: res.waveId })),
  })
  const accept = useMutation<void, Error, string>({
    mutationFn: async (waveId) => {
      const res = await authFetch<{ contact: Contact }>(`/waves/${waveId}/accept`, { method: 'POST' })
      edit((prev) => applyAccepted(prev, { contact: res.contact, waveId }, me))
    },
    onError: (error, waveId) => {
      if (error instanceof ApiError && (error.code === 'wave_expired' || error.code === 'not_found')) {
        edit((prev) => removeWave(prev, waveId))
      }
    },
  })
  const decline = useMutation<void, Error, string>({
    mutationFn: async (waveId) => {
      await authFetch(`/waves/${waveId}/decline`, { method: 'POST' })
      edit((prev) => removeWave(prev, waveId))
    },
  })

  return { accept, decline, dismissMeeting: () => setMeeting(null), incoming, me, meeting, stateOf, wave, waves }
}
