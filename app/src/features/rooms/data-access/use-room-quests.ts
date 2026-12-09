import type { LeaderboardResponse, Quest, QuestsResponse } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { useCallback, useEffect, useRef, useState } from 'react'

import { useSession } from '@/features/auth/data-access/session-provider'
import { badgeLabel } from '@/features/card/util/card-view'
import type { SocketStatus } from '@/features/rooms/data-access/use-room-socket'
import { earnedOnce } from '@/features/rooms/util/quests'

const TOAST_MS = 4000

/** The quests of the room; `['quests', roomId]` is the truth and is refetched whenever the socket opens. */
export function useRoomQuests(roomId: string, status: SocketStatus) {
  const { authFetch, session } = useSession()
  const query = useQuery<Quest[]>({
    enabled: !!session,
    queryFn: async () => (await authFetch<QuestsResponse>(`/rooms/${roomId}/quests`)).quests,
    queryKey: ['quests', roomId],
  })
  const { refetch } = query
  useEffect(() => {
    if (status === 'open') void refetch()
  }, [status, refetch])
  return query
}

/** The room leaderboard, refetched when the socket opens and (by the socket) after a handshake. No retry on 403. */
export function useRoomLeaderboard(roomId: string, status: SocketStatus) {
  const { authFetch, session } = useSession()
  const query = useQuery<LeaderboardResponse>({
    enabled: !!session,
    queryFn: () => authFetch<LeaderboardResponse>(`/rooms/${roomId}/leaderboard`),
    queryKey: ['leaderboard', roomId],
    retry: false,
  })
  const { refetch } = query
  useEffect(() => {
    if (status === 'open') void refetch()
  }, [status, refetch])
  return query
}

/** The "Badge earned" toast text, set when a quest first reaches its target in a room, for a few seconds. */
export function useBadgeToast(roomId: string) {
  const [text, setText] = useState<string | null>(null)
  const seen = useRef(new Set<string>())
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const onQuest = useCallback(
    (quest: Quest | undefined, progress: number) => {
      if (!earnedOnce(seen.current, roomId, quest, progress) || !quest) return
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      setText(`Badge earned: ${badgeLabel(quest.badge)}`)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setText(null), TOAST_MS)
    },
    [roomId],
  )
  return { onQuest, text }
}
