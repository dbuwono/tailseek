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

/** Send viewer-specific room updates so membership never bypasses a privacy setting. */
/** Apply registry changes after the transaction's reads so a write cannot race its own checks. */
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

  /** Withhold numbers during a recount so viewers cannot see aggregates based on hidden or departed members. */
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

  /** Snapshot the numbers already shown so a public record cannot reveal additional attendee data. */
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

  /** Require changes from at least three contributors so viewers cannot infer individual PnL by subtraction. */
  function gatedPnl(roomId: string, members: Member[], value: number | null): number | null {
    if (value === null) return null
    const parts = pnlParts(members)
    const shown = pnlShown.get(roomId) ?? []
    if (shown.some((before) => pnlChanges(before, parts, MIN_GROUP) < MIN_GROUP))
      return ticked.get(roomId)?.roomPnlPct ?? null
    pnlShown.set(roomId, [...shown, parts])
    return value
  }

  function numbers(roomId: string) {
    const members = registry.members(roomId)
    const { sharedBag, roomPnlPct } = computeAggregates(members)
    return { sharedBag, roomPnlPct: gatedPnl(roomId, members, roomPnlPct), fearGreed }
  }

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

  /** Hide holdings numbers until recount so a joiner cannot see data from a departed or hidden card. */
  function recount(roomId: string) {
    recounts.add(roomId)
    publish(roomId)
  }

  const notify = ({ roomId, profileId, reason }: Removal) => hub.send(profileId, { t: 'removed', roomId, reason })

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

  /** Relay only allowed offsets so exact coordinates are never stored or sent to other members. */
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
    /** Preserve pin throttling across rejoins so reconnecting cannot bypass the limit. */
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
    forget(profileId: string) {
      const roomId = registry.roomOf(profileId)
      if (roomId !== undefined && registry.leave(roomId, profileId)) recount(roomId)
    },
    /** Refresh room visibility with the profile write so privacy and block changes take effect together. */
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
    /** Ignore identical metrics so routine wallet polls do not trigger redundant room broadcasts. */
    setMetrics(profileId: string, metrics: WalletMetrics) {
      const roomId = registry.roomOf(profileId)
      const member = roomId === undefined ? undefined : registry.member(roomId, profileId)
      if (!roomId || !member || JSON.stringify(member.metrics) === JSON.stringify(metrics)) return
      member.metrics = metrics
      publish(roomId)
    },
    setFearGreed(value: number | null) {
      fearGreed = value
    },
    aggregates: (roomId: string): Aggregates => aggregatesOf(roomId, registry.members(roomId)),
    /** Return the last broadcast bag so quests use the same token ranking members see. */
    sharedBag: (roomId: string): SharedToken[] => shownBags.get(roomId) ?? [],
    metricsOf: (roomId: string, profileId: string): WalletMetrics | null =>
      registry.member(roomId, profileId)?.metrics ?? null,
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
    async past(q: Sql, roomId: string): Promise<{ aggregates: Aggregates; recordedAt: string } | null> {
      const [row] = await q<{ recorded_at: Date; data: Aggregates }[]>`
        select recorded_at, data from room_snapshots where room_id = ${roomId}`
      return row ? { aggregates: row.data, recordedAt: iso(row.recorded_at) } : null
    },
    count: registry.count,
    view(roomId: string, viewerId: string, address: string) {
      const viewer = registry.member(roomId, viewerId)
      const target = registry.members(roomId).find((member) => member.address === address)
      return {
        inRoom: viewer !== undefined,
        ghost: viewer?.preset === 'ghost',
        member: viewer && target ? visibleMember(viewer, target) : null,
      }
    },
    meetPoint(roomId: string, profileId: string): string | null {
      const member = registry.member(roomId, profileId)
      return member && member.preset !== 'ghost' ? member.meetPoint : null
    },
    /** Delete the centre on close so a finished room does not retain its coordinates. */
    async close(tx: Tx, roomId: string) {
      await tx`update rooms set lat = null, lng = null, closed_at = ${iso(now())} where id = ${roomId} and closed_at is null`
      stillHeld(tx)
      closeMembers(roomId)
    },
    /** Send and rebuild room updates outside the lock so fan-out cannot hold open a write transaction. */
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
