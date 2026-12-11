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
import type { Sql, Tx } from '../db'
import { iso } from '../http'
import { narrativeDna } from '../metrics/metrics'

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

const LIFETIME: readonly [number, BadgeId][] = [
  [1, 'first-handshake'],
  [25, 'shake-25'],
]

function walletBadges(holdings: TokenMetrics[]): BadgeId[] {
  return [
    ...(holdings.some((holding) => holding.tier === 'diamond') ? ['diamond-hands' as const] : []),
    ...(holdings.some((holding) => holding.dipBuyer) ? ['dip-buyer' as const] : []),
  ]
}

type Handshake = { id: string; room_id: string; profile_a: string | null; profile_b: string | null }
export type Note = { profileId: string; message: WsServerMessage }

/** Credit only card fields the participant may see so quests cannot reveal hidden holdings. */
/** Key credits by participant and quest so repeated confirmation cannot award duplicate progress. */
export function createQuests({ db, write, live, now }: Pick<Deps, 'db' | 'write' | 'live' | 'now'>) {
  /** Skip missing profiles under the write lock so an account deletion cannot break another person's read. */
  const award = (tx: Tx, profileId: string, badge: BadgeId) =>
    tx`insert into badges (profile_id, badge_id, earned_at)
       select ${profileId}::text, ${badge}::text, ${iso(now())}::timestamptz
       where exists (select 1 from profiles where id = ${profileId})
       on conflict do nothing`

  const credits = async (q: Sql, profileId: string, roomId: string) =>
    new Map(
      (
        await q<{ quest_id: QuestId; n: number }[]>`
          select quest_id, count(*)::int as n from quest_credits
          where profile_id = ${profileId} and room_id = ${roomId} group by quest_id`
      ).map((row) => [row.quest_id, row.n]),
    )

  async function earned(q: Sql, roomId: string, me: string, other: string): Promise<Set<QuestId>> {
    const [row] = await q<{ address: string }[]>`select address from profiles where id = ${other}`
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

  async function credit(tx: Tx, handshake: Handshake, me: string, quests: Set<QuestId>): Promise<Note[]> {
    const notes: Note[] = []
    const other = handshake.profile_a === me ? handshake.profile_b : handshake.profile_a
    for (const quest of QUESTS) {
      if (!quests.has(quest.id)) continue
      const inserted = await tx`
        insert into quest_credits (profile_id, room_id, quest_id, other_profile_id, created_at)
        values (${me}, ${handshake.room_id}, ${quest.id}, ${other}, ${iso(now())})
        on conflict do nothing`
      if (inserted.count === 0) continue
      const progress = (await credits(tx, me, handshake.room_id)).get(quest.id) ?? 0
      if (progress >= quest.target) await award(tx, me, quest.badge)
      if (progress <= quest.target)
        notes.push({ profileId: me, message: { t: 'quest', roomId: handshake.room_id, questId: quest.id, progress } })
    }
    const [{ n }] = await tx<{ n: number }[]>`
      select ((select count(*) from handshakes where profile_a = ${me} and status = 'complete')
            + (select count(*) from handshakes where profile_b = ${me} and status = 'complete'))::int as n`
    for (const [count, badge] of LIFETIME) if (n >= count) await award(tx, me, badge)
    return notes
  }

  return {
    /** Award credit in the handshake transaction so neither can persist without the other. */
    async onHandshake(tx: Tx, handshake: Handshake): Promise<Note[]> {
      const { profile_a: a, profile_b: b } = handshake
      if (!a || !b) return []
      const forA = await earned(tx, handshake.room_id, a, b)
      const forB = await earned(tx, handshake.room_id, b, a)
      return [...(await credit(tx, handshake, a, forA)), ...(await credit(tx, handshake, b, forB))]
    },
    /** Catch up missed room time against the card visible on the next read. */
    async catchUp(roomId: string, profileId: string): Promise<void> {
      const missed = await db<Handshake[]>`
        select h.id, h.room_id, h.profile_a, h.profile_b from handshakes h
        where h.room_id = ${roomId} and h.status = 'complete' and ${profileId} in (h.profile_a, h.profile_b)
          and h.profile_a is not null and h.profile_b is not null
          and not exists (select 1 from quest_credits c
            where c.profile_id = ${profileId} and c.room_id = h.room_id and c.quest_id = 'five-hands'
              and c.other_profile_id = case when h.profile_a = ${profileId} then h.profile_b else h.profile_a end)`
      const otherOf = (handshake: Handshake) =>
        (handshake.profile_a === profileId ? handshake.profile_b : handshake.profile_a)!
      const due: Handshake[] = []
      for (const handshake of missed)
        if ((await earned(db, roomId, profileId, otherOf(handshake))).size > 0) due.push(handshake)
      if (due.length === 0) return
      // Recheck under the lock because the visible card may have changed.
      await write(async (tx) => {
        for (const handshake of due)
          await credit(tx, handshake, profileId, await earned(tx, roomId, profileId, otherOf(handshake)))
      })
    },
    async progress(q: Sql, roomId: string, profileId: string): Promise<Quest[]> {
      const done = await credits(q, profileId, roomId)
      return QUESTS.map((quest) => ({ ...quest, progress: Math.min(done.get(quest.id) ?? 0, quest.target) }))
    },
    async leaderboard(q: Sql, roomId: string, viewerId: string): Promise<LeaderboardResponse | null> {
      const handshakes = await q<{ address: string; n: number }[]>`
        select p.address, count(*)::int as n from handshakes h join profiles p on p.id in (h.profile_a, h.profile_b)
        where h.room_id = ${roomId} and h.status = 'complete' group by p.address`
      const board = live.board(roomId, viewerId)
      if (!board) return null
      const counts = new Map(handshakes.map((row) => [row.address, row.n]))
      const rows: Omit<LeaderboardEntry, 'handshakes'>[] = [
        ...(board.ghost ? [] : [{ address: board.address, skrName: board.skrName, demo: board.demo }]),
        ...board.members.map(({ address, skrName, demo }) => ({ address, skrName, demo })),
      ]
      return {
        handshakes: rows
          .map((row) => ({ ...row, handshakes: counts.get(row.address) ?? 0 }))
          .sort((x, y) => y.handshakes - x.handshakes || (x.address < y.address ? -1 : 1)),
        sharedBag: live.sharedBag(roomId),
      }
    },
    /** Award wallet badges only from complete data because partial scans use reduced tiers. */
    async badges(profileId: string, status: MetricsStatus, holdings: TokenMetrics[]): Promise<Badge[]> {
      const read = async () =>
        (
          await db<{ badge_id: BadgeId; earned_at: Date }[]>`
            select badge_id, earned_at from badges where profile_id = ${profileId} order by earned_at, badge_id`
        ).map((row) => ({ id: row.badge_id, earnedAt: iso(row.earned_at) }))
      const earned = await read()
      const due = status === 'ready' ? walletBadges(holdings).filter((id) => !earned.some((b) => b.id === id)) : []
      if (due.length === 0) return earned
      await write(async (tx) => {
        for (const badge of due) await award(tx, profileId, badge)
      })
      return read()
    },
  }
}
