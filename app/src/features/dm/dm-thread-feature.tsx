import { useLocalSearchParams } from 'expo-router'
import { useMemo, useState } from 'react'
import { FlatList, KeyboardAvoidingView, View } from 'react-native'
import Animated, { FadeIn } from 'react-native-reanimated'

import { errorCode } from '@/features/auth/data-access/api-fetch'
import { useSession } from '@/features/auth/data-access/session-provider'
import { useBackOrHome } from '@/features/core/data-access/use-back-or-home'
import { ellipsify } from '@/features/core/util/ellipsify'
import { useMarkRead, useSendDm, useThread } from '@/features/dm/data-access/use-dm'
import { DmBubble } from '@/features/dm/ui/dm-bubble'
import { DmComposer, DmFooter } from '@/features/dm/ui/dm-composer'
import { chatRows, keepMark } from '@/features/dm/util/dm-thread'
import { useOpenProfile } from '@/features/network/data-access/use-open-profile'
import { memberName } from '@/features/rooms/util/member-name'
import { TsAvatar } from '@/features/ui/ui/ts-avatar'
import { TsChip } from '@/features/ui/ui/ts-chip'
import { TsHeader } from '@/features/ui/ui/ts-header'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsScreen } from '@/features/ui/ui/ts-screen'
import { TsSeal } from '@/features/ui/ui/ts-seal'
import { TsBone, TsSkeleton } from '@/features/ui/ui/ts-skeleton'
import { TsState } from '@/features/ui/ui/ts-state'
import { TsTag } from '@/features/ui/ui/ts-tag'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapSelection } from '@/features/ui/util/haptics'
import { TS } from '@/features/ui/util/ts-colors'

const QUICK_REPLIES = ['gm 👋', 'Where are you?', 'Meet at the entrance?']

/** Theirs at the left, yours at the right, newest last, as wide as short messages are. */
const BUBBLES = [
  { mine: false, width: '52%' },
  { mine: false, width: '34%' },
  { mine: true, width: '46%' },
  { mine: false, width: '60%' },
  { mine: true, width: '38%' },
  { mine: true, width: '56%' },
] as const
/** A white shape with a hairline, as their bubbles and the field are. */
const WHITE = { backgroundColor: TS.surface, borderColor: TS.line, borderWidth: 1 }

/** The thread while it loads: bubbles at both sides above the place of the composer. */
function ThreadSkeleton() {
  return (
    <TsSkeleton label="Loading chat" style={{ flex: 1 }}>
      <View style={{ flex: 1, justifyContent: 'flex-end', overflow: 'hidden', paddingBottom: 12 }}>
        {BUBBLES.map(({ mine, width }, i) => (
          <View
            key={i}
            style={{
              alignItems: mine ? 'flex-end' : 'flex-start',
              paddingHorizontal: 16,
              paddingTop: BUBBLES[i - 1]?.mine === mine ? 4 : 12,
            }}
          >
            <TsBone height={40} radius={20} style={mine ? undefined : WHITE} width={width} />
          </View>
        ))}
      </View>
      <DmFooter>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TsBone height={40} radius={20} style={[WHITE, { flex: 1 }]} />
          <TsBone size={40} />
        </View>
      </DmFooter>
    </TsSkeleton>
  )
}

/**
 * The chat with one person of your network, in the stack of the tab it was opened from; the tab bar steps away here.
 * The person in the header opens their profile. Messages poll while the screen is on top (see `useThread`).
 */
export function DmThreadFeature() {
  const { address } = useLocalSearchParams<{ address: string }>()
  const back = useBackOrHome()
  const openProfile = useOpenProfile()
  const me = useSession().session?.address ?? ''
  const thread = useThread(address)
  const messages = useMemo(() => thread.data?.pages.flatMap((p) => p.messages) ?? [], [thread.data])
  const { dismiss, queued, retry, send } = useSendDm(address, messages)
  const peer = thread.data?.pages[0]?.peer
  const name = peer ? memberName(peer) : ellipsify(address ?? '', 4)
  // The highest read mark so far: a slower answer can carry a lower one, and "Seen" must not go back.
  const [mark, setMark] = useState(0)
  const nextMark = keepMark(mark, thread.data?.pages.map((p) => p.peerReadUpTo) ?? [])
  if (nextMark !== mark) setMark(nextMark)
  const rows = chatRows(messages, queued, me, new Date(), nextMark)
  useMarkRead(address, messages.find((m) => m.from !== me)?.id ?? null)

  // The newest id when the thread first loaded: only what comes after it animates in, never the history.
  // ponytail: such a message animates again if the list recycles its cell after a long scroll; track seen keys if it shows.
  const [baseline, setBaseline] = useState<number | null>(null)
  if (thread.data && baseline === null) setBaseline(messages[0]?.id ?? 0)

  const code = errorCode(thread.error)
  const missing = code === 'not_found'
  const closed = code === 'not_in_network'

  const header = (
    <TsHeader
      onBack={back}
      title={
        <TsPressScale
          accessibilityHint="Opens the profile"
          accessibilityLabel={`${name}${peer?.verified ? ', verified Seeker' : ''}${peer?.demo ? ', demo' : ''}`}
          accessibilityRole="button"
          onPress={() => {
            tapSelection()
            openProfile(address)
          }}
          style={{
            alignItems: 'center',
            alignSelf: 'flex-start',
            flexDirection: 'row',
            gap: 8,
            height: 44,
            maxWidth: '100%',
          }}
        >
          <TsAvatar address={address ?? ''} demo={peer?.demo} size={32} />
          <TsText numberOfLines={1} style={{ flexShrink: 1 }} variant="rowTitle">
            {name}
          </TsText>
          {peer?.verified ? <TsSeal size={15} /> : null}
          {peer?.demo ? <TsTag label="DEMO" tone="outline" /> : null}
        </TsPressScale>
      }
    />
  )

  if (missing || (!thread.data && !closed)) {
    if (!missing && !thread.isError) {
      return (
        <TsScreen bottom={false}>
          {header}
          <ThreadSkeleton />
        </TsScreen>
      )
    }
    return (
      <TsScreen>
        {header}
        {missing ? (
          <TsState kind="empty" text="This chat isn't available." />
        ) : (
          <TsState kind="error" onRetry={() => void thread.refetch()} text="Chat didn't load." />
        )}
      </TsScreen>
    )
  }

  return (
    <TsScreen bottom={false}>
      {header}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        {rows.length > 0 ? (
          <FlatList
            ListFooterComponent={
              thread.isFetchingNextPage ? (
                <TsText className="text-center" style={{ paddingTop: 16 }} variant="meta">
                  Loading…
                </TsText>
              ) : undefined
            }
            // Inverted: the top padding sits above the composer, the bottom one over the oldest message.
            contentContainerStyle={{ paddingBottom: 8, paddingTop: 12 }}
            data={rows}
            inverted
            keyExtractor={(row) => row.key}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            onEndReached={() => {
              if (thread.hasNextPage && !thread.isFetchingNextPage) void thread.fetchNextPage()
            }}
            onEndReachedThreshold={0.5}
            renderItem={({ item }) => (
              <DmBubble
                fresh={baseline !== null && (item.id === null || item.id > baseline)}
                name={name}
                onDismiss={() => dismiss(item.clientId)}
                onRetry={() => retry(item)}
                row={item}
              />
            )}
          />
        ) : closed ? (
          <View style={{ flex: 1 }} />
        ) : (
          <Animated.View
            entering={FadeIn.duration(220)}
            style={{ alignItems: 'center', flex: 1, gap: 8, justifyContent: 'center', padding: 32 }}
          >
            <TsAvatar address={address ?? ''} demo={peer?.demo} size={64} />
            <TsText className="text-center" style={{ marginTop: 8 }} variant="heading">
              {`Say hi to ${name}`}
            </TsText>
            <TsText className="text-center text-ts-text-2">Plan where to meet.</TsText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginTop: 12 }}>
              {QUICK_REPLIES.map((text) => (
                <TsChip key={text} label={text} onPress={() => send(text)} />
              ))}
            </View>
          </Animated.View>
        )}
        {closed ? (
          <DmFooter>
            <TsText
              accessibilityLiveRegion="polite"
              className="text-center text-ts-text-2"
              style={{ paddingVertical: 8 }}
            >
              You can message after a handshake.
            </TsText>
          </DmFooter>
        ) : (
          <DmComposer onSend={send} />
        )}
      </KeyboardAvoidingView>
    </TsScreen>
  )
}
