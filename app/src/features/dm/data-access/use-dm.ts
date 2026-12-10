import { useStore } from '@nanostores/react'
import type { DmHistoryResponse, DmInboxResponse, DmSendResponse } from '@tailseek/sdk'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { useFocusEffect, useIsFocused } from 'expo-router'
import { atom } from 'nanostores'
import { useCallback, useEffect, useRef } from 'react'

import { errorCode } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'
import { type Outgoing, outbox, type OutboxAction, withSent } from '@/features/dm/util/dm-thread'

/**
 * Outside a room there is no socket, so chats poll: an open thread every 3 s, the inbox every 20 s and on focus. Both
 * stop while the screen is not on top, and react-query pauses them while the app is in the background.
 */
const THREAD_POLL_MS = 3_000
const INBOX_POLL_MS = 20_000

/** Answers a retry will not change: no such chat (or a block), or no handshake yet. */
export const isClosed = (error: unknown) => {
  const code = errorCode(error)
  return code === 'not_found' || code === 'not_in_network'
}

const path = (peer: string) => `/dm/${encodeURIComponent(peer)}`

/** Your unconfirmed messages per `me:peer`, in memory: they outlive the screen, so a send in flight still lands. */
const outboxes = atom<Record<string, Outgoing[]>>({})
const NONE: Outgoing[] = []
const edit = (key: string, action: OutboxAction) =>
  outboxes.set({ ...outboxes.get(), [key]: outbox(outboxes.get()[key] ?? NONE, action) })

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
    refetchInterval: (q) => (focused && !isClosed(q.state.error) ? THREAD_POLL_MS : false),
    retry: false,
  })
}

/**
 * Sends to `peer` at once into the outbox, then posts. A confirmed message moves into the history cache; a failed one
 * stays marked until `retry`, which posts the same client ID so the server never stores it twice.
 */
export function useSendDm(peer: string) {
  const { authFetch, session } = useSession()
  const client = useQueryClient()
  const me = session?.address ?? ''
  const key = `${me}:${peer}`
  const queued = useStore(outboxes)[key] ?? NONE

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
      edit(key, { clientId, type: 'fail' })
      if (isClosed(error)) void client.invalidateQueries({ queryKey: thread })
    }
  }

  return {
    queued,
    retry: (o: Pick<Outgoing, 'clientId' | 'text'>) => {
      edit(key, { clientId: o.clientId, type: 'retry' })
      void post(o.clientId, o.text)
    },
    /** `text` is already trimmed and within `DM_LIMITS.maxChars`. */
    send: (text: string) => {
      const clientId = crypto.randomUUID()
      edit(key, { message: { at: new Date().toISOString(), clientId, text }, type: 'send' })
      void post(clientId, text)
    },
  }
}

/** Moves your read mark up to `upTo` (the newest message from the peer) while the thread is on screen. */
export function useMarkRead(peer: string, upTo: number | null) {
  const { authFetch, session } = useSession()
  const client = useQueryClient()
  const focused = useIsFocused()
  const marked = useRef(0)
  const me = session?.address
  useEffect(() => {
    if (!focused || upTo === null || upTo <= marked.current) return
    marked.current = upTo
    authFetch(`${path(peer)}/read`, { body: { upTo }, method: 'PUT' }).then(
      () => client.invalidateQueries({ queryKey: ['dm', me, 'inbox'] }),
      () => {
        // Lets a later render try again.
        marked.current = 0
      },
    )
  }, [authFetch, client, focused, me, peer, upTo])
}
