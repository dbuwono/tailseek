import type { LeaderboardEntry, Quest } from '@tailseek/sdk'
import { View } from 'react-native'

import { shareMessage } from '@/features/card/util/share-message'
import { leaderboardShareText } from '@/features/card/util/share-text'
import { PixelAvatar } from '@/features/pixel/ui/pixel-avatar'
import { PixelButton } from '@/features/pixel/ui/pixel-button'
import { PixelChip } from '@/features/pixel/ui/pixel-chip'
import { PixelIcon } from '@/features/pixel/ui/pixel-art'
import { PixelPanel } from '@/features/pixel/ui/pixel-panel'
import { PixelText } from '@/features/pixel/ui/pixel-text'
import { PX } from '@/features/pixel/util/pixel-colors'
import { isDone } from '@/features/rooms/util/quests'
import { memberName } from '@/features/rooms/util/member-name'

function QuestRow({ quest }: { quest: Quest }) {
  const done = isDone(quest)
  const pct = Math.min(100, (quest.progress / Math.max(quest.target, 1)) * 100)
  return (
    <PixelPanel>
      <View
        accessibilityLabel={`${quest.title}, ${quest.progress} of ${quest.target}${done ? ', done' : ''}`}
        accessible
        className="gap-2 p-3"
      >
        <PixelText variant="label">{quest.title}</PixelText>
        <View style={{ backgroundColor: PX.sunk, height: 8 }}>
          <View style={{ backgroundColor: done ? PX.green : PX.amber, height: 8, width: `${pct}%` }} />
        </View>
        <View className="flex-row items-center gap-2">
          {done ? <PixelIcon color={PX.green} name="check" /> : null}
          <PixelText className="flex-1" variant="small">
            {done ? 'Done' : `${quest.progress}/${quest.target}`}
          </PixelText>
        </View>
      </View>
    </PixelPanel>
  )
}

/** The third tab: the four quests, then the handshake leaderboard (nothing for it when it did not load). */
export function RoomQuests({
  leaders,
  me,
  quests,
  roomName,
}: {
  leaders: LeaderboardEntry[] | undefined
  me: string
  quests: Quest[] | undefined
  roomName: string
}) {
  return (
    <View style={{ gap: 12 }}>
      {quests?.map((q) => (
        <QuestRow key={q.id} quest={q} />
      ))}
      {leaders ? (
        <PixelPanel>
          <View className="gap-2 p-3">
            <PixelText variant="label">LEADERBOARD</PixelText>
            {leaders.length === 0 || leaders.every((l) => l.handshakes === 0) ? (
              <PixelText variant="small">No handshakes yet.</PixelText>
            ) : (
              leaders.map((l, i) => (
                <View
                  accessibilityLabel={`${i + 1}, ${memberName(l)}, ${l.handshakes} ${l.handshakes === 1 ? 'handshake' : 'handshakes'}${l.address === me ? ', you' : ''}`}
                  accessible
                  className="flex-row items-center gap-2"
                  key={l.address}
                  style={{
                    backgroundColor: l.address === me ? PX.raised : undefined,
                    minHeight: 44,
                    paddingHorizontal: 4,
                  }}
                >
                  <PixelText style={{ width: 24 }} variant="small">{`${i + 1}`}</PixelText>
                  <PixelAvatar seed={l.address} size={28} />
                  <PixelText className="flex-1" numberOfLines={1}>
                    {memberName(l)}
                  </PixelText>
                  {l.address === me ? (
                    <View style={{ alignSelf: 'center' }}>
                      <PixelChip label="YOU" tone="gold" />
                    </View>
                  ) : null}
                  <PixelText
                    style={{ color: PX.amber }}
                    variant="small"
                  >{`${l.handshakes} ${l.handshakes === 1 ? 'shake' : 'shakes'}`}</PixelText>
                </View>
              ))
            )}
            <PixelButton
              accessibilityLabel="Share my rank"
              label="SHARE"
              onPress={() => void shareMessage(leaderboardShareText(roomName, leaders, me))}
              variant="secondary"
            />
          </View>
        </PixelPanel>
      ) : null}
    </View>
  )
}
