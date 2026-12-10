import {
  isInside,
  type Aggregates,
  type LatLng,
  type RemovedReason,
  type SharedToken,
  type VisibleMember,
} from '@tailseek/sdk'

import { toProfile, type ProfileRow } from '../auth/profiles'
import { stillHeld, type Sql, type Tx, type Write } from '../db'
import { iso } from '../http'
import type { WalletMetrics } from '../metrics/engine'
import type { Pulse } from '../pulse/pulse'
import type { Tasks } from '../tasks'
import type { Hub } from '../ws/hub'
import { offsetM } from './join'
import { createRegistry, type Member, type Removal } from './registry'
import { computeAggregates, MIN_GROUP, pnlChanges, pnlParts, visibleMember } from './view'

export type Live = ReturnType<typeof createLive>
type Place = { center: LatLng; radiusM: number }
type Numbers = { sharedBag: SharedToken[]; roomPnlPct: number | null; fearGreed: number | null }

const PIN_INTERVAL_MS = 5_000
const PUBLISH_DELAY_MS = 100

/**
 * The live side of rooms: the registry, the room updates over the hub, the pin relay and the room close. Each member
 * gets its own `room` message, because what a member sees depends on the viewer. Changes within 100 ms go out as one
 * update per room, so a burst of joins costs a few sends, not one per join. Ceiling: each update sends every viewer
 * the full list, n² member views per update: about 10,000 for a room of 100. With B4 holdings a member view is about
 * 2 KB, so one update is about 20 MB of JSON; send diffs if a load test with holdings is too slow.
 *
 * The member and Ghost counts change at once. The numbers from holdings (`sharedBag`, `roomPnlPct`) and Fear & Greed
 * change on the 30-second sweep, in a message of their own after the waiting update, so a join or new metrics alone
 * never change the counts and these numbers in one message. After a leave, a re-join or a privacy change, the next
 * update carries the new numbers too (see `recount`), so the Shared Bag never counts a card that is gone. A room of
 * fewer than 3 members shows no tick numbers, so the members who stay never see the numbers of a group that no longer
 * exists. The Shared Bag counts only what the member cards show, and the room PnL passes the gate of `gatedPnl`.
 * Limit: after new metrics, the Shared Bag can count the old holdings until the next sweep.
 *
 * The Room Pulse follows the Shared Bag that the room shows, and goes to the members of the room.
 *
 * The methods that go with a database write (`join`, `refresh`, `close`, `sweep`) take the `tx` of that write. They
 * do their awaits first and their registry steps last, in one synchronous block, so no other write runs between a
 * check and the registry change. The other methods change memory only. The update timer and the room record run
 * through `tasks`.
 */
export function createLive({
  db,
  hub,
  now,
  pulse,
  tasks,
}: {
  db: Sql
  hub: Hub
  now: () => number
  pulse: Pulse
  tasks: Tasks
}) {
  const registry = createRegistry()
  const dirty = new Set<string>()
  const ticked = new Map<string, Numbers>()
  const pnlShown = new Map<string, Map<string, string>[]>()
  const recounts = new Set<string>()
  const shownBags = new Map<string, SharedToken[]>()
  const records = new Map<string, Promise<unknown>>()
  let fearGreed: number | null = null

  /** A room shows its holdings numbers and its pulse only with at least 3 members and no recount waiting. */
  const showsNumbers = (roomId: string, count: number) => count >= MIN_GROUP && !recounts.has(roomId)

  const visibleTo = (viewer: Member, members: Member[]): VisibleMember[] =>
    members.flatMap((target) => visibleMember(viewer, target) ?? [])

  const aggregatesOf = (roomId: string, members: Member[]): Aggregates => ({
    ...computeAggregates(members),
    sharedBag: [],
    roomPnlPct: null,
    fearGreed,
    ...(showsNumbers(roomId, members.length) ? { ...ticked.get(roomId), pulsePct: pulse.pct(roomId) } : undefined),
  })

  const viewOf = (roomId: string, viewer: Member, members: Member[]) => ({
    aggregates: aggregatesOf(roomId, members),
    members: visibleTo(viewer, members),
  })

  /**
   * Keeps the numbers that an open room, public or private, shows with the most members in `room_snapshots`, for spectate after the
   * room closes. On the same member count, numbers with a Shared Bag or a room PnL beat numbers without, and else the
   * later ones win. They are the numbers every viewer got, so the record names nobody and tells no more than the room
   * did. It is written while the room is open, so a restart or a room that ends empty at its time keeps it. A failed
   * write is logged and skipped: the record is extra, and the update already went out. The writes of one room run one
   * after the other in call order, so on an equal rank the later numbers win, as they did. The numbers are copied
   * when the record is queued: the write runs later, and it stores the numbers as they were sent.
   */
  function record(roomId: string, aggregates: Aggregates) {
    const at = iso(now())
    const data = structuredClone(aggregates)
    const write = () => db`
      insert into room_snapshots (room_id, recorded_at, data)
      select id, ${at}::timestamptz, ${data}::json from rooms where id = ${roomId} and closed_at is null
      on conflict (room_id) do update set recorded_at = excluded.recorded_at, data = excluded.data
      where snapshot_rank(excluded.data) >= snapshot_rank(room_snapshots.data)`
    const next = (records.get(roomId) ?? Promise.resolve()).then(write, write)
    records.set(roomId, next)
    tasks.run('room record', () =>
      next.finally(() => {
        if (records.get(roomId) === next) records.delete(roomId)
      }),
    )
  }

  function send(roomId: string) {
    const members = registry.members(roomId)
    const aggregates = aggregatesOf(roomId, members)
    for (const viewer of members)
      hub.send(viewer.profileId, { t: 'room', aggregates, members: visibleTo(viewer, members) })
    shownBags.set(roomId, aggregates.sharedBag)
    if (showsNumbers(roomId, members.length)) record(roomId, aggregates)
  }

  function flush() {
    const rooms = [...dirty]
    dirty.clear()
    for (const roomId of rooms) {
      if (recounts.delete(roomId)) setNumbers(roomId, numbers(roomId))
      send(roomId)
    }
  }

  /** Sets the numbers of a room and gives the pulse its Shared Bag. Without numbers the room has no pulse. */
  function setNumbers(roomId: string, next?: Numbers) {
    if (!next) {
      ticked.delete(roomId)
      return pulse.untrack(roomId)
    }
    ticked.set(roomId, next)
    pulse.track(roomId, new Map(next.sharedBag.map(({ token, holders }) => [token, holders])))
  }

  function publish(roomId: string) {
    if (dirty.size === 0) tasks.later('room update', PUBLISH_DELAY_MS, async () => flush())
    dirty.add(roomId)
  }

  /**
   * The room PnL to show: null below 3 members with a PnL value. Else the new value only when its parts differ in at
   * least 3 members (added, removed or changed) from the parts of every value shown in the room since it opened, and
   * else the value shown last. Thus no two values that a viewer sees differ by the parts of only one or two members,
   * also when members leave and come back. The list keeps one entry per value shown, until the room closes; a check
   * reads about 3 members of each entry, because `pnlChanges` stops at 3.
   */
  function gatedPnl(roomId: string, members: Member[], value: number | null): number | null {
    if (value === null) return null
    const parts = pnlParts(members)
    const shown = pnlShown.get(roomId) ?? []
    if (shown.some((before) => pnlChanges(before, parts, MIN_GROUP) < MIN_GROUP))
      return ticked.get(roomId)?.roomPnlPct ?? null
    pnlShown.set(roomId, [...shown, parts])
    return value
  }

  /** The numbers of one room from its members now, after the room PnL gate. */
  function numbers(roomId: string) {
    const members = registry.members(roomId)
    const { sharedBag, roomPnlPct } = computeAggregates(members)
    return { sharedBag, roomPnlPct: gatedPnl(roomId, members, roomPnlPct), fearGreed }
  }

  /**
   * Recomputes the numbers from holdings for every room. A room whose numbers changed gets its waiting update first,
   * with the old numbers, then the new numbers at once; a room with a recount waiting gets both in one message.
   */
  function tick() {
    for (const roomId of ticked.keys()) if (registry.count(roomId) === 0) setNumbers(roomId)
    for (const roomId of registry.rooms()) {
      const recount = recounts.delete(roomId)
      const next = numbers(roomId)
      if (JSON.stringify(next) === JSON.stringify(ticked.get(roomId))) continue
      if (dirty.delete(roomId) && !recount) send(roomId)
      setNumbers(roomId, next)
      send(roomId)
    }
  }

  /**
   * After a member left, joined the same room again or changed its privacy: the next update of the room carries new
   * numbers. Until it goes out, a viewer gets no holdings numbers, so a joiner never sees a number that counts a card
   * that is gone. A burst of changes within 100 ms makes one recount, not one per change.
   */
  function recount(roomId: string) {
    recounts.add(roomId)
    publish(roomId)
  }

  const notify = ({ roomId, profileId, reason }: Removal) => hub.send(profileId, { t: 'removed', roomId, reason })

  /** A heartbeat, from the socket or `POST /rooms/:id/heartbeat`: why the member is out, or null when it is in. */
  function heartbeat(roomId: string, profileId: string, inside: boolean): RemovedReason | null {
    const removal = registry.heartbeat(roomId, profileId, inside, now())
    if (!removal) return null
    notify(removal)
    if (removal.reason === 'outside') recount(removal.roomId)
    return removal.reason
  }

  async function toMember(q: Sql, row: ProfileRow, meetPoint: string | null): Promise<Member> {
    const profile = toProfile(row)
    const blocked = await q<{ blocked_address: string }[]>`
      select blocked_address from blocks where blocker_profile_id = ${row.id}`
    return {
      profileId: row.id,
      address: row.address,
      verified: profile.verified,
      demo: row.demo,
      skrName: profile.skrName,
      preset: profile.preset,
      toggles: profile.toggles,
      hiddenTokens: profile.hiddenTokens,
      meetPoint,
      blocks: new Set(blocked.map((block) => block.blocked_address)),
      metrics: null,
      lastSeen: now(),
      pinAt: null,
    }
  }

  const canPin = (member: Member) => member.preset === 'open' && member.toggles.pin

  /**
   * Relays a pin only from an Open member with the pin switch on, from inside the radius, at most every 5 seconds, and
   * only to the members whose view of the sender has `pinOn`. The position is never stored: only the offset leaves.
   */
  function relayPin(profileId: string, roomId: string, position: LatLng) {
    const sender = registry.member(roomId, profileId)
    const place = registry.place(roomId)
    if (!sender || !place || !canPin(sender)) return
    const at = now()
    if (sender.pinAt !== null && at - sender.pinAt < PIN_INTERVAL_MS) return
    if (!isInside(position, place.center, place.radiusM, 0)) return
    const first = sender.pinAt === null
    sender.pinAt = at
    const { dxM, dyM } = offsetM(place.center, position)
    for (const viewer of registry.members(roomId))
      if (visibleMember(viewer, sender)?.pinOn)
        hub.send(viewer.profileId, { t: 'pin', address: sender.address, dxM, dyM })
    if (first) publish(roomId)
  }

  function closeMembers(roomId: string) {
    pnlShown.delete(roomId)
    shownBags.delete(roomId)
    setNumbers(roomId)
    for (const member of registry.close(roomId)) notify({ roomId, profileId: member.profileId, reason: 'closed' })
  }

  pulse.listen((message) => {
    if (!showsNumbers(message.roomId, registry.count(message.roomId))) return
    for (const member of registry.members(message.roomId)) hub.send(member.profileId, message)
  })

  hub.listen({
    message(profileId, message) {
      if (message.t === 'pos') return relayPin(profileId, message.roomId, message)
      heartbeat(message.roomId, profileId, message.inside)
    },
    open(profileId) {
      const roomId = registry.roomOf(profileId)
      const viewer = roomId === undefined ? undefined : registry.member(roomId, profileId)
      if (roomId && viewer) hub.send(profileId, { t: 'room', ...viewOf(roomId, viewer, registry.members(roomId)) })
    },
  })

  return {
    /**
     * Adds the member and sends the update to the room, and to the room it left. A second join of the same room keeps
     * the pin time, so a re-join does not reset the pin limit, and recounts the numbers, because the new preset can
     * show less. A join to an empty room drops the old holdings numbers, so the joiner never sees the numbers of the
     * members who left; the room PnL gate keeps its list. Returns what the joiner sees. Run it last in the write of the
     * join: its one read comes first, then the registry steps.
     */
    async join(tx: Tx, roomId: string, place: Place, row: ProfileRow, meetPoint: string | null) {
      const member = await toMember(tx, row, meetPoint)
      stillHeld(tx)
      if (registry.count(roomId) === 0) setNumbers(roomId)
      const before = registry.member(roomId, row.id)
      member.pinAt = before?.pinAt ?? null
      const left = registry.join(roomId, place.center, place.radiusM, member)
      if (left !== undefined) recount(left)
      if (before) recount(roomId)
      else publish(roomId)
      return viewOf(roomId, member, registry.members(roomId))
    },
    leave(roomId: string, profileId: string) {
      if (registry.leave(roomId, profileId)) recount(roomId)
    },
    heartbeat,
    /** Takes the profile out of the room it is in, as a leave, for an account that is gone. */
    forget(profileId: string) {
      const roomId = registry.roomOf(profileId)
      if (roomId !== undefined && registry.leave(roomId, profileId)) recount(roomId)
    },
    /**
     * Reads the profile and its blocks again for the room the profile is in, so the others see a change at once. Every
     * profile writer calls it: privacy, sign-in, and the sign-in that takes a Genesis Token away. The pin state ends
     * when the member can no longer pin. Run it in the write that changed the profile or its blocks. Its reads come
     * first; then it finds the member again, so a leave during the reads leaves nothing to change.
     */
    async refresh(tx: Tx, profileId: string) {
      const roomId = registry.roomOf(profileId)
      if (roomId === undefined) return
      const [row] = await tx<ProfileRow[]>`select * from profiles where id = ${profileId}`
      if (!row) return
      const fresh = await toMember(tx, row, null)
      await tx`update room_visits set last_preset = ${row.preset} where profile_id = ${profileId} and room_id = ${roomId}`
      stillHeld(tx)
      const member = registry.member(roomId, profileId)
      if (!member || registry.roomOf(profileId) !== roomId) return
      Object.assign(member, {
        ...fresh,
        meetPoint: member.meetPoint,
        metrics: member.metrics,
        lastSeen: member.lastSeen,
        pinAt: canPin(fresh) ? member.pinAt : null,
      })
      recount(roomId)
    },
    /**
     * Puts the wallet metrics on the member, in whatever room it is now. The room numbers follow at the next tick. The
     * same metrics again send nothing, so a poll that gives the stored metrics does not update the room.
     */
    setMetrics(profileId: string, metrics: WalletMetrics) {
      const roomId = registry.roomOf(profileId)
      const member = roomId === undefined ? undefined : registry.member(roomId, profileId)
      if (!roomId || !member || JSON.stringify(member.metrics) === JSON.stringify(metrics)) return
      member.metrics = metrics
      publish(roomId)
    },
    /** The Fear & Greed value for every room, sent at the next tick. */
    setFearGreed(value: number | null) {
      fearGreed = value
    },
    aggregates: (roomId: string): Aggregates => aggregatesOf(roomId, registry.members(roomId)),
    /**
     * The Shared Bag of the last room update, which the members see until the next update, also while a recount
     * waits. Empty before the first update.
     */
    sharedBag: (roomId: string): SharedToken[] => shownBags.get(roomId) ?? [],
    /** The wallet metrics of a member of the room, or null. */
    metricsOf: (roomId: string, profileId: string): WalletMetrics | null =>
      registry.member(roomId, profileId)?.metrics ?? null,
    /**
     * The room as the viewer sees it for the leaderboard: its own address and name, whether it is a Ghost, and the
     * members it sees. Null when the viewer is not in the room.
     */
    board(roomId: string, viewerId: string) {
      const viewer = registry.member(roomId, viewerId)
      if (!viewer) return null
      const members = visibleTo(viewer, registry.members(roomId))
      return {
        address: viewer.address,
        skrName: viewer.skrName,
        ghost: viewer.preset === 'ghost',
        demo: viewer.demo,
        members,
      }
    },
    /** The record that `record` kept for a room, or null. */
    async past(q: Sql, roomId: string): Promise<{ aggregates: Aggregates; recordedAt: string } | null> {
      const [row] = await q<{ recorded_at: Date; data: Aggregates }[]>`
        select recorded_at, data from room_snapshots where room_id = ${roomId}`
      return row ? { aggregates: row.data, recordedAt: iso(row.recorded_at) } : null
    },
    count: registry.count,
    /**
     * `inRoom` is false when the viewer is not a member, `ghost` true when the viewer is a Ghost in the room; `member`
     * is null when the viewer may not see the target.
     */
    view(roomId: string, viewerId: string, address: string) {
      const viewer = registry.member(roomId, viewerId)
      const target = registry.members(roomId).find((member) => member.address === address)
      return {
        inRoom: viewer !== undefined,
        ghost: viewer?.preset === 'ghost',
        member: viewer && target ? visibleMember(viewer, target) : null,
      }
    },
    /** The meet point of a member of the room, or null when the member set none, is a Ghost or is not in the room. */
    meetPoint(roomId: string, profileId: string): string | null {
      const member = registry.member(roomId, profileId)
      return member && member.preset !== 'ghost' ? member.meetPoint : null
    },
    /**
     * Closes one room in the write of the caller: the center is deleted and every member gets `removed` with reason
     * `closed`. Idempotent.
     */
    async close(tx: Tx, roomId: string) {
      await tx`update rooms set lat = null, lng = null, closed_at = ${iso(now())} where id = ${roomId} and closed_at is null`
      stillHeld(tx)
      closeMembers(roomId)
    },
    /**
     * Every 30 s. In one write: closes the rooms past `closesAt`, and their members get `removed` with reason
     * `closed`. Then, from memory only and outside the write lock: removes the members silent for 5 minutes and
     * updates the room numbers from holdings, so no transaction stays open while the room updates are built and sent.
     */
    async sweep(write: Write) {
      await write(async (tx) => {
        const at = iso(now())
        const due = await tx<{ id: string }[]>`
          update rooms set lat = null, lng = null, closed_at = ${at}
          where closed_at is null and closes_at <= ${at} returning id`
        stillHeld(tx)
        for (const { id } of due) closeMembers(id)
      })
      const removals = registry.sweep(now())
      for (const removal of removals) notify(removal)
      for (const roomId of new Set(removals.map((removal) => removal.roomId))) publish(roomId)
      tick()
    },
  }
}
