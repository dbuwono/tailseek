import type {
  Badge,
  BadgeId,
  LeaderboardEntry,
  LeaderboardResponse,
  MetricsStatus,
  Quest,
  QuestId,
  TokenMetrics,
  WsServerMessage,
} from '@tailseek/sdk'

import type { Deps } from '../app'
import { iso } from '../http'
import { narrativeDna } from '../metrics/metrics'

/** The four room quests (spec 5.11), in the order the app shows them. */
const QUESTS: readonly Omit<Quest, 'progress'>[] = [
  {
    id: 'top-token',
    title: "Shake hands with 3 holders of the room's top token",
    target: 3,
    badge: 'top-token-trio',
  },
  { id: 'diamond-hand', title: 'Meet a Diamond hand', target: 1, badge: 'met-diamond-hand' },
  { id: 'other-dna', title: 'Meet a different Narrative DNA', target: 1, badge: 'different-dna' },
  { id: 'five-hands', title: 'Shake 5 hands tonight', target: 5, badge: 'five-hands' },
]

/** The badges for completed handshakes over the whole life of the account, by the count that earns them. */
const LIFETIME: readonly [number, BadgeId][] = [
  [1, 'first-handshake'],
  [25, 'shake-25'],
]

/** The wallet badges that holdings earn: a Diamond token gives `diamond-hands`, a Dip Buyer token `dip-buyer`. */
function walletBadges(holdings: TokenMetrics[]): BadgeId[] {
  return [
    ...(holdings.some((holding) => holding.tier === 'diamond') ? ['diamond-hands' as const] : []),
    ...(holdings.some((holding) => holding.dipBuyer) ? ['dip-buyer' as const] : []),
  ]
}

type Handshake = { id: string; room_id: string; profile_a: string | null; profile_b: string | null }
/** A socket message to send after the transaction that made it commits. */
export type Note = { profileId: string; message: WsServerMessage }

/**
 * Room quests, badges and the leaderboard (spec 5.11). When a handshake completes, each side gets one credit per quest
 * that the card of the other earns at that moment, as that side sees the card in the room: no credit for a person who
 * left, a Ghost or a blocked pair, and only from the fields that the card shows. The top token is the top of the Shared
 * Bag that the room shows now, also while a recount waits. A credit row is unique per profile, room, quest and other
 * person, so one person counts once per quest and a second call for the same handshake changes nothing. A badge row is
 * unique per profile and badge, so a badge is earned once. Limit: a person who deletes the account and signs in again
 * is a new person, the same as a new wallet.
 */
export function createQuests({ db, live, now }: Pick<Deps, 'db' | 'live' | 'now'>) {
  const award = (profileId: string, badge: BadgeId) =>
    db.run('insert or ignore into badges (profile_id, badge_id, earned_at) values (?, ?, ?)', [
      profileId,
      badge,
      iso(now()),
    ])

  const credits = (profileId: string, roomId: string) =>
    new Map(
      (
        db
          .query(
            'select quest_id, count(*) as n from quest_credits where profile_id = ? and room_id = ? group by quest_id',
          )
          .all(profileId, roomId) as { quest_id: QuestId; n: number }[]
      ).map((row) => [row.quest_id, row.n]),
    )

  /** The quests that the card of `other` earns for `me` now, in the room. */
  function earned(roomId: string, me: string, other: string): Set<QuestId> {
    const row = db.query('select address from profiles where id = ?').get(other) as { address: string } | null
    const seen = row && live.view(roomId, me, row.address).member
    if (!seen) return new Set()
    const top = live.sharedBag(roomId)[0]?.token
    const mine = narrativeDna(live.metricsOf(roomId, me)?.dna ?? [])[0]?.category
    const theirs = seen.narrativeDna?.[0]?.category
    const rules: Record<QuestId, boolean> = {
      'top-token': top !== undefined && seen.holdings.some((holding) => holding.token === top),
      'diamond-hand': seen.holdings.some((holding) => holding.tier === 'diamond'),
      'other-dna': mine !== undefined && theirs !== undefined && mine !== theirs,
      'five-hands': true,
    }
    return new Set(QUESTS.filter((quest) => rules[quest.id]).map((quest) => quest.id))
  }

  /** Writes the credits of one side and its badges. Returns a `quest` message for each progress that changed. */
  function credit(handshake: Handshake, me: string, quests: Set<QuestId>): Note[] {
    const notes: Note[] = []
    for (const quest of QUESTS) {
      if (!quests.has(quest.id)) continue
      const { changes } = db.run(
        `insert or ignore into quest_credits (profile_id, room_id, quest_id, other_profile_id, created_at)
         values (?, ?, ?, ?, ?)`,
        [
          me,
          handshake.room_id,
          quest.id,
          handshake.profile_a === me ? handshake.profile_b : handshake.profile_a,
          iso(now()),
        ],
      )
      if (changes === 0) continue
      const progress = credits(me, handshake.room_id).get(quest.id) ?? 0
      if (progress >= quest.target) award(me, quest.badge)
      if (progress <= quest.target)
        notes.push({ profileId: me, message: { t: 'quest', roomId: handshake.room_id, questId: quest.id, progress } })
    }
    const { n } = db
      .query(
        `select (select count(*) from handshakes where profile_a = ?1 and status = 'complete')
              + (select count(*) from handshakes where profile_b = ?1 and status = 'complete') as n`,
      )
      .get(me) as { n: number }
    for (const [count, badge] of LIFETIME) if (n >= count) award(me, badge)
    return notes
  }

  return {
    /**
     * Writes the credits and badges of a handshake that completes. Call it in the transaction that completes the
     * handshake, so a failure undoes both, and send the returned messages after the commit.
     */
    onHandshake(handshake: Handshake): Note[] {
      const { profile_a: a, profile_b: b } = handshake
      if (!a || !b) return []
      const forA = earned(handshake.room_id, a, b)
      const forB = earned(handshake.room_id, b, a)
      return [...credit(handshake, a, forA), ...credit(handshake, b, forB)]
    },
    /** The four quests of a profile in a room, with progress at most the target. */
    progress(roomId: string, profileId: string): Quest[] {
      const done = credits(profileId, roomId)
      return QUESTS.map((quest) => ({ ...quest, progress: Math.min(done.get(quest.id) ?? 0, quest.target) }))
    },
    /** The leaderboard of the room as the viewer sees it, or null when the viewer is not in the room. */
    leaderboard(roomId: string, viewerId: string): LeaderboardResponse | null {
      const board = live.board(roomId, viewerId)
      if (!board) return null
      const counts = new Map(
        (
          db
            .query(
              `select p.address, count(*) as n from handshakes h join profiles p on p.id in (h.profile_a, h.profile_b)
               where h.room_id = ? and h.status = 'complete' group by p.address`,
            )
            .all(roomId) as { address: string; n: number }[]
        ).map((row) => [row.address, row.n]),
      )
      const rows: Omit<LeaderboardEntry, 'handshakes'>[] = [
        ...(board.ghost ? [] : [{ address: board.address, demo: board.demo }]),
        ...board.members.map(({ address, skrName, demo }) => ({ address, skrName, demo })),
      ]
      return {
        handshakes: rows
          .map((row) => ({ ...row, handshakes: counts.get(row.address) ?? 0 }))
          .sort((x, y) => y.handshakes - x.handshakes || (x.address < y.address ? -1 : 1)),
        sharedBag: live.sharedBag(roomId),
      }
    },
    /**
     * Awards the wallet badges that ready metrics earn, then lists every badge of the profile, oldest first. A partial
     * or old read earns nothing, because a partial build uses the reduced tiers.
     */
    badges(profileId: string, status: MetricsStatus, holdings: TokenMetrics[]): Badge[] {
      if (status === 'ready') for (const badge of walletBadges(holdings)) award(profileId, badge)
      return (
        db
          .query('select badge_id, earned_at from badges where profile_id = ? order by earned_at, badge_id')
          .all(profileId) as { badge_id: BadgeId; earned_at: string }[]
      ).map((row) => ({ id: row.badge_id, earnedAt: row.earned_at }))
    },
  }
}
