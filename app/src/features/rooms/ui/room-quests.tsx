import type { BadgeId, LeaderboardEntry, Quest } from '@tailseek/sdk'
import { View } from 'react-native'

import { badgeLabel } from '@/features/card/util/card-view'
import { shareMessage } from '@/features/card/util/share-message'
import { leaderboardShareText } from '@/features/card/util/share-text'
import { memberName } from '@/features/rooms/util/member-name'
import { isDone } from '@/features/rooms/util/quests'
import { TsAvatar } from '@/features/ui/ui/ts-avatar'
import { TsButton } from '@/features/ui/ui/ts-button'
import { TsEmptyLine } from '@/features/ui/ui/ts-empty-line'
import { TsIcon, type TsIconName } from '@/features/ui/ui/ts-icon'
import { TsPressScale } from '@/features/ui/ui/ts-press-scale'
import { TsSectionHeader } from '@/features/ui/ui/ts-section-header'
import { TsTag } from '@/features/ui/ui/ts-tag'
import { TsText } from '@/features/ui/ui/ts-text'
import { tapLight, tapSelection } from '@/features/ui/util/haptics'
import { TS, TS_GUTTER } from '@/features/ui/util/ts-colors'

const QUEST_ICONS: Partial<Record<BadgeId, TsIconName>> = {
  'different-dna': 'star',
  'five-hands': 'handshake',
  'met-diamond-hand': 'diamond',
  'top-token-trio': 'star',
}

function QuestRow({ quest }: { quest: Quest }) {
  const done = isDone(quest)
  const pct = Math.min(100, (quest.progress / Math.max(quest.target, 1)) * 100)
  return (
    <View
      accessibilityLabel={`${quest.title}, ${quest.progress} of ${quest.target}${done ? ', done' : ''}`}
      accessible
      style={{
        borderBottomColor: TS.line,
        borderBottomWidth: 1,
        flexDirection: 'row',
        gap: 12,
        paddingHorizontal: TS_GUTTER,
        paddingVertical: 16,
      }}
    >
      <View
        style={{
          alignItems: 'center',
          backgroundColor: done ? TS.upSoft : TS.accentSoft,
          borderRadius: 22,
          height: 44,
          justifyContent: 'center',
          width: 44,
        }}
      >
        <TsIcon
          color={done ? TS.up : TS.accent}
          name={done ? 'check' : (QUEST_ICONS[quest.badge] ?? 'star')}
          size={22}
          strokeWidth={done ? 2.25 : 1.75}
        />
      </View>
      <View style={{ flex: 1, gap: 10 }}>
        <TsText variant="rowTitle">{quest.title}</TsText>
        <View style={{ backgroundColor: TS.fill2, borderRadius: 3, height: 6, overflow: 'hidden' }}>
          <View style={{ backgroundColor: done ? TS.up : TS.accent, height: 6, width: `${pct}%` }} />
        </View>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8, justifyContent: 'space-between' }}>
          <TsText className="font-inter-medium" style={{ color: done ? TS.up : TS.text }} variant="meta">
            {done ? 'Done' : `${quest.progress} of ${quest.target}`}
          </TsText>
          <TsTag
            label={`${done ? 'Earned' : 'Badge'} · ${badgeLabel(quest.badge)}`}
            tone={done ? 'accent' : 'neutral'}
          />
        </View>
      </View>
    </View>
  )
}

type LeaderRowProps = {
  entry: LeaderboardEntry
  last: boolean
  me: string
  onSelect: (address: string) => void
  rank: number
}

/** Other leaderboard rows open their member card. */
function LeaderRow({ entry: l, last, me, onSelect, rank }: LeaderRowProps) {
  const mine = l.address === me
  const label = `${rank}, ${memberName(l)}, ${l.handshakes} ${l.handshakes === 1 ? 'handshake' : 'handshakes'}${mine ? ', you' : ''}`
  const row = (
    <View
      style={{
        alignItems: 'center',
        backgroundColor: mine ? TS.accentSoft : undefined,
        borderBottomColor: TS.line,
        borderBottomWidth: last ? 0 : 1,
        flexDirection: 'row',
        gap: 12,
        minHeight: 60,
        paddingHorizontal: TS_GUTTER,
      }}
    >
      <TsText className="font-inter-semibold text-ts-text-2" style={{ minWidth: 20 }}>{`${rank}`}</TsText>
      <TsAvatar address={l.address} demo={l.demo} size={36} />
      <View style={{ alignItems: 'center', flex: 1, flexDirection: 'row', gap: 4 }}>
        <TsText numberOfLines={1} style={{ flexShrink: 1 }} variant="rowTitle">
          {memberName(l)}
        </TsText>
        {l.demo ? <TsTag label="DEMO" tone="outline" /> : null}
        {mine ? <TsTag label="YOU" tone="neutral" /> : null}
      </View>
      <TsText className="font-inter-medium">{`${l.handshakes} ${l.handshakes === 1 ? 'shake' : 'shakes'}`}</TsText>
    </View>
  )
  if (mine)
    return (
      <View accessibilityLabel={label} accessible>
        {row}
      </View>
    )
  return (
    <TsPressScale
      accessibilityHint="Opens the card"
      accessibilityLabel={label}
      accessibilityRole="button"
      onPress={() => {
        tapSelection()
        onSelect(l.address)
      }}
      scale={0.98}
    >
      {row}
    </TsPressScale>
  )
}

/** The third tab: the four quests, then the handshake leaderboard (nothing for it when it did not load). */
export function RoomQuests({
  leaders,
  me,
  onSelect,
  quests,
  roomName,
}: {
  leaders: LeaderboardEntry[] | undefined
  me: string
  onSelect: (address: string) => void
  quests: Quest[] | undefined
  roomName: string
}) {
  return (
    <View>
      {quests ? (
        <TsSectionHeader secondary={`${quests.filter(isDone).length} of ${quests.length} done`} title="Quests" />
      ) : null}
      {quests?.map((q) => (
        <QuestRow key={q.id} quest={q} />
      ))}
      {leaders ? (
        <>
          <TsSectionHeader secondary="handshakes" title="Leaderboard" />
          {leaders.some((l) => l.handshakes > 0) ? (
            <>
              {leaders.map((l, i) => (
                <LeaderRow
                  entry={l}
                  key={l.address}
                  last={i === leaders.length - 1}
                  me={me}
                  onSelect={onSelect}
                  rank={i + 1}
                />
              ))}
              <View style={{ paddingHorizontal: TS_GUTTER, paddingVertical: 12 }}>
                <TsButton
                  label="Share my rank"
                  onPress={() => {
                    tapLight()
                    void shareMessage(leaderboardShareText(roomName, leaders, me))
                  }}
                  variant="secondary"
                />
              </View>
            </>
          ) : (
            <TsEmptyLine style={{ paddingBottom: 12 }} text="No handshakes yet." />
          )}
        </>
      ) : null}
    </View>
  )
}
