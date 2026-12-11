import type { JoinResponse, RemovedReason, WsServerMessage } from '@tailseek/sdk'

import { errorCode } from '../../auth/data-access/api-fetch.ts'
import { FixUnavailableError } from '../../discover/util/join-failure-message.ts'

/** Ignore pins because the app never subscribes to anyone's position. */
export type RoomMessage = Exclude<WsServerMessage, { t: 'pin' }>

type Fields = Record<string, unknown>

const REMOVED_REASONS: readonly unknown[] = ['outside', 'timeout', 'closed'] satisfies RemovedReason[]
const HANDSHAKE_STATUSES: readonly unknown[] = ['waiting', 'complete']
const FINAL_JOIN_ERRORS: readonly unknown[] = [
  'outside_radius',
  'room_closed',
  'mocked_location',
  'coarse_location',
  'not_found',
  'forbidden',
]

const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null
const isString = (value: unknown): value is string => typeof value === 'string'
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const isNumberOrNull = (value: unknown) => value === null || isNumber(value)

const TIERS: readonly unknown[] = ['diamond', 'paper', 'rock', 'tourist']

const isListOf = (value: unknown, item: (v: unknown) => boolean) => Array.isArray(value) && value.every(item)
const optional = (value: unknown, check: (v: unknown) => boolean) => value === undefined || check(value)
const isBoolean = (value: unknown) => typeof value === 'boolean'

const isSharedToken = (value: unknown) =>
  isFields(value) &&
  isString(value.token) &&
  isString(value.symbol) &&
  isNumber(value.holders) &&
  isNumberOrNull(value.avgHoldDays)

const isAggregates = (value: unknown) =>
  isFields(value) &&
  isNumber(value.memberCount) &&
  isNumber(value.ghostCount) &&
  isListOf(value.sharedBag, isSharedToken) &&
  isNumberOrNull(value.roomPnlPct) &&
  isNumberOrNull(value.fearGreed) &&
  isNumberOrNull(value.pulsePct)

const isHolding = (value: unknown) =>
  isFields(value) &&
  optional(value.token, isString) &&
  optional(value.symbol, isString) &&
  optional(value.tier, (v) => TIERS.includes(v)) &&
  optional(value.portfolioPct, isNumber) &&
  optional(value.holdDays, isNumberOrNull) &&
  optional(value.drawdown, isNumberOrNull) &&
  optional(value.vsEntry, isNumberOrNull) &&
  optional(value.dipBuyer, isBoolean) &&
  optional(value.neverSold, isBoolean)

const isSlice = (value: unknown) => isFields(value) && isString(value.category) && isNumber(value.pct)

const isMember = (value: unknown) =>
  isFields(value) &&
  isString(value.address) &&
  isString(value.preset) &&
  isListOf(value.holdings, isHolding) &&
  optional(value.narrativeDna, (v) => isListOf(v, isSlice))

function isRoomMessage(m: Fields): boolean {
  switch (m.t) {
    case 'room':
      return isAggregates(m.aggregates) && isListOf(m.members, isMember)
    case 'pulse':
      return isString(m.roomId) && isNumber(m.pct)
    case 'wave':
      return isString(m.waveId) && isString(m.from)
    case 'wave_accepted':
      return isString(m.waveId) && isFields(m.contact) && isString(m.contact.address)
    case 'handshake':
      return isString(m.handshakeId) && HANDSHAKE_STATUSES.includes(m.status)
    case 'quest':
      return isString(m.roomId) && isString(m.questId) && isNumber(m.progress)
    case 'removed':
      return isString(m.roomId) && REMOVED_REASONS.includes(m.reason)
    case 'dm':
      return isString(m.peer) && isFields(m.message)
    case 'dm_read':
      return isString(m.peer) && isNumber(m.upTo)
    default:
      return false
  }
}

export function parseServerMessage(raw: unknown): RoomMessage | null {
  let data: unknown
  try {
    data = JSON.parse(String(raw))
  } catch {
    return null
  }
  return isFields(data) && isRoomMessage(data) ? (data as RoomMessage) : null
}

export function applyRoomMessage(
  prev: JoinResponse | undefined,
  msg: Extract<RoomMessage, { t: 'pulse' | 'room' }>,
): JoinResponse | undefined {
  if (!prev) return prev
  if (msg.t === 'room') return { ...prev, aggregates: msg.aggregates, members: msg.members }
  return { ...prev, aggregates: { ...prev.aggregates, pulsePct: msg.pct } }
}

export type CloseStep = 'rate_limited' | 'replaced' | 'retry' | 'sign_out'

/** `codes` is the sdk `WS_CLOSE`; passed in so this file needs no runtime sdk import. */
export function closeStep(
  code: number | undefined,
  codes: { rateLimited: number; replaced: number; sessionExpired: number },
): CloseStep {
  if (code === codes.sessionExpired) return 'sign_out'
  if (code === codes.replaced) return 'replaced'
  if (code === codes.rateLimited) return 'rate_limited'
  return 'retry'
}

export type RemovedStep = 'closed' | 'outside' | 'rejoin' | 'restored'

export function removedStep({
  inside,
  reason,
  restored,
}: {
  inside: boolean
  reason: RemovedReason
  restored: boolean
}): RemovedStep {
  if (restored) return 'restored'
  if (reason === 'timeout' && inside) return 'rejoin'
  return reason === 'closed' ? 'closed' : 'outside'
}

export function isFinalJoinError(error: unknown): boolean {
  return error instanceof FixUnavailableError || FINAL_JOIN_ERRORS.includes(errorCode(error))
}
