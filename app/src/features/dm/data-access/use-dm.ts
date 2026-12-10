import { useStore } from '@nanostores/react'
import type { DmHistoryResponse, DmInboxResponse, DmMessage, DmSendResponse } from '@tailseek/sdk'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { useFocusEffect, useIsFocused } from 'expo-router'
import { atom } from 'nanostores'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'

import { errorCode } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'
import {
  isClosedCode,
  newestId,
  type Outgoing,
  outbox,
  type OutboxAction,
  sendFailure,
  shouldMark,
  threadPoll,
  withSent,
} from '@/features/dm/util/dm-thread'

/**
 * Outside a room there is no socket, so chats poll: an open thread every 3 s, the inbox every 20 s and on focus. Both
 * stop while the screen is not on top, and react-query pauses them while the app is in the background.
 */
const THREAD_POLL_MS = 3_000
const INBOX_POLL_MS = 20_000
/** How long a failed read mark waits before it goes again. */
const MARK_RETRY_MS = 5_000

const path = (peer: string) => `/dm/${encodeURIComponent(peer)}`

/** Your unconfirmed messages per `me:peer`, in memory: they outlive the screen, so a send in flight still lands. */
const outboxes = atom<Record<string, readonly Outgoing[]>>({})
const NONE: readonly Outgoing[] = []
function edit(key: string, action: OutboxAction) {
  const old = outboxes.get()[key] ?? NONE
  const next = outbox(old, action)
  if (next !== old) outboxes.set({ ...outboxes.get(), [key]: next })
}

/** True while the app is in front: `useIsFocused` alone stays true in the background. */
function useAppActive() {
  const [active, setActive] = useState(AppState.currentState === 'active')
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setActive(state === 'active'))
    return () => sub.remove()
  }, [])
  return active
}

/** Your threads from `/dm`, newest first. It refetches when its screen comes into focus. */
export function useInbox() {
  const { authFetch, session } = useSession()
  const focused = useIsFocused()
  const query = useQuery({
    enabled: !!session,
    queryFn: () => authFetch<DmInboxResponse>('/dm'),
    queryKey: ['dm', session?.address, 'inbox'],
    refetchInterval: focused ? INBOX_POLL_MS : false,
    retry: false,
  })
  const { refetch } = query
  useFocusEffect(
    useCallback(() => {
      void refetch()
    }, [refetch]),
  )
  return query
}

/** The messages with `peer`, newest first, a page at a time with `before`. Polls while on top and the chat is open. */
export function useThread(peer: string) {
  const { authFetch, session } = useSession()
  const focused = useIsFocused()
  return useInfiniteQuery({
    enabled: !!session && !!peer,
    getNextPageParam: (last: DmHistoryResponse) => last.nextBefore,
    initialPageParam: null as number | null,
    queryFn: ({ pageParam }) =>
      authFetch<DmHistoryResponse>(`${path(peer)}${pageParam === null ? '' : `?before=${pageParam}`}`),
    queryKey: ['dm', session?.address, 'thread', peer],
    // ponytail: a poll refetches every loaded page; poll the newest page alone if long scrolled-back threads get common.
    refetchInterval: (q) => threadPoll(focused, errorCode(q.state.error), THREAD_POLL_MS),
    retry: false,
  })
}

/**
 * Sends to `peer` at once into the outbox, then posts. A confirmed message moves into the history cache; a failed one
 * is marked `retry` or `final` (see `sendFailure`) until you retry or delete it. `messages` is the loaded history: an
 * outgoing message it already holds leaves the outbox, and a new one goes after its newest id.
 */
export function useSendDm(peer: string, messages: readonly DmMessage[]) {
  const { authFetch, session } = useSession()
  const client = useQueryClient()
  const me = session?.address ?? ''
  const key = `${me}:${peer}`
  const queued = useStore(outboxes)[key] ?? NONE
  const after = newestId(messages)

  useEffect(() => {
    if (queued.length === 0) return
    edit(key, { stored: new Set(messages.filter((m) => m.from === me).map((m) => m.clientId)), type: 'prune' })
  }, [key, me, messages, queued.length])

  async function post(clientId: string, text: string) {
    const thread = ['dm', me, 'thread', peer]
    try {
      const { message } = await authFetch<DmSendResponse>(path(peer), { body: { clientId, text } })
      // A poll that started before the send must not land after it and drop the message for 3 s.
      await client.cancelQueries({ queryKey: thread })
      client.setQueryData(thread, (prev: Parameters<typeof withSent>[0]) => withSent(prev, message))
      edit(key, { clientId, type: 'confirm' })
      void client.invalidateQueries({ queryKey: ['dm', me, 'inbox'] })
    } catch (error) {
      const code = errorCode(error)
      edit(key, { clientId, failure: sendFailure(code), type: 'fail' })
      if (isClosedCode(code)) void client.invalidateQueries({ queryKey: thread })
    }
  }

  return {
    dismiss: (clientId: string) => edit(key, { clientId, type: 'dismiss' }),
    queued,
    retry: (o: Pick<Outgoing, 'clientId' | 'text'>) => {
      edit(key, { after, clientId: o.clientId, type: 'retry' })
      void post(o.clientId, o.text)
    },
    /** `text` is already trimmed and within `DM_LIMITS.maxChars`. */
    send: (text: string) => {
      const clientId = crypto.randomUUID()
      edit(key, { message: { after, at: new Date().toISOString(), clientId, text }, type: 'send' })
      void post(clientId, text)
    },
  }
}

/**
 * Moves your read mark up to `upTo` (the newest message from the peer) while the thread is on screen and the app is in
 * front. A failed mark goes again after a few seconds.
 */
export function useMarkRead(peer: string, upTo: number | null) {
  const { authFetch, session } = useSession()
  const client = useQueryClient()
  const focused = useIsFocused()
  const active = useAppActive()
  const marked = useRef(0)
  const [attempt, setAttempt] = useState(0)
  const me = session?.address
  useEffect(() => {
    if (!shouldMark(upTo, marked.current, focused && active)) return
    marked.current = upTo
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    authFetch(`${path(peer)}/read`, { body: { upTo }, method: 'PUT' }).then(
      () => client.invalidateQueries({ queryKey: ['dm', me, 'inbox'] }),
      (error: unknown) => {
        // A closed thread never takes a mark: no retry. Only the newest attempt may undo its own mark.
        if (cancelled || isClosedCode(errorCode(error))) return
        if (marked.current === upTo) marked.current = 0
        timer = setTimeout(() => setAttempt((n) => n + 1), MARK_RETRY_MS)
      },
    )
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [active, attempt, authFetch, client, focused, me, peer, upTo])
}
