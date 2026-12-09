import type { LeaderboardResponse, Quest, QuestsResponse } from '@tailseek/sdk'
import { useQuery } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { useCallback, useEffect, useRef, useState } from 'react'

import { useSession } from '@/features/auth/data-access/session-provider'
import { badgeLabel } from '@/features/card/util/card-view'
import type { SocketStatus } from '@/features/rooms/data-access/use-room-socket'
import { earnedOnce, earnedText, seedDone } from '@/features/rooms/util/quests'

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

/**
 * The badge toast text. Badges earned while `setBlocked(true)` (a sheet covers the screen) wait, and the timer starts once
 * it is free; badges earned together show in one toast.
 */
export function useBadgeToast(roomId: string) {
  const [blocked, setBlocked] = useState(false)
  const [labels, setLabels] = useState<string[]>([])
  const seen = useRef(new Set<string>())
  const onQuest = useCallback(
    (quest: Quest | undefined, progress: number) => {
      if (!quest || !earnedOnce(seen.current, roomId, quest, progress)) return
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      setLabels((prev) => [...prev, badgeLabel(quest.badge)])
    },
    [roomId],
  )
  const seed = useCallback((quests: Quest[] | undefined) => quests && seedDone(seen.current, roomId, quests), [roomId])
  const shown = labels.length > 0 && !blocked
  useEffect(() => {
    if (!shown) return
    const timer = setTimeout(() => setLabels([]), TOAST_MS)
    return () => clearTimeout(timer)
  }, [shown, labels])
  return { onQuest, seed, setBlocked, text: shown ? earnedText(labels) : null }
}
