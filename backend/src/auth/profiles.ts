import type { Database } from 'bun:sqlite'
import { isAddress } from '@solana/kit'
import {
  PRESET_TOGGLES,
  PRIVACY_FIELDS,
  type MetricsStatus,
  type Preset,
  type PrivacyUpdate,
  type Profile,
} from '@tailseek/sdk'

import type { Identity } from '../chain'
import { iso } from '../http'

export type ProfileRow = {
  id: string
  address: string
  sgt_mint: string | null
  skr_name: string | null
  preset: Preset
  toggles: string
  auto_approve: number
  hidden_tokens: string
}

const MAX_HIDDEN_TOKENS = 200
const FIELDS = new Set<string>(PRIVACY_FIELDS)

export const isPreset = (value: unknown): value is Preset =>
  typeof value === 'string' && Object.hasOwn(PRESET_TOGGLES, value)

/**
 * The contract view of a row. The row stores only the switches the user sent; the others take the preset defaults
 * here, so a preset change also changes the switches the user never touched.
 */
export function toProfile(row: ProfileRow): Profile {
  return {
    address: row.address,
    skrName: row.skr_name,
    verified: row.sgt_mint !== null,
    preset: row.preset,
    toggles: { ...PRESET_TOGGLES[row.preset], ...JSON.parse(row.toggles) },
    autoApprove: row.auto_approve === 1,
    hiddenTokens: JSON.parse(row.hidden_tokens),
  }
}

/**
 * Finds or creates the profile of a wallet and stores what the chain says about it, in one transaction. A field the
 * chain could not read (undefined) keeps its stored value. One Genesis Token mint verifies one profile: the mint is
 * first taken from any other profile, so the unique column never fails. `displaced` names those profiles.
 */
export function signInProfile(
  db: Database,
  owner: string,
  identity: Identity,
  now: number,
): { profile: ProfileRow; displaced: string[] } {
  return db.transaction(() => {
    db.run('insert into profiles (id, address, created_at) values (?, ?, ?) on conflict (address) do nothing', [
      crypto.randomUUID(),
      owner,
      iso(now),
    ])
    const displaced = identity.sgtMint
      ? (
          db
            .query('update profiles set sgt_mint = null where sgt_mint = ? and address != ? returning id')
            .all(identity.sgtMint, owner) as { id: string }[]
        ).map((row) => row.id)
      : []
    if (identity.sgtMint !== undefined) {
      db.run('update profiles set sgt_mint = ? where address = ?', [identity.sgtMint, owner])
    }
    if (identity.skrName !== undefined) {
      db.run('update profiles set skr_name = ? where address = ?', [identity.skrName, owner])
    }
    return { profile: db.query('select * from profiles where address = ?').get(owner) as ProfileRow, displaced }
  })()
}

/** Checks a privacy body at the trust boundary. Returns null for any unknown preset, switch or token. */
export function parsePrivacyUpdate(body: Record<string, unknown> | null): PrivacyUpdate | null {
  if (!body) return null
  const { preset, toggles, autoApprove, hiddenTokens } = body
  if (!isPreset(preset) || typeof autoApprove !== 'boolean') return null
  if (!toggles || typeof toggles !== 'object' || Array.isArray(toggles)) return null
  const switches = Object.entries(toggles)
  if (switches.some(([field, on]) => !FIELDS.has(field) || typeof on !== 'boolean')) return null
  if (!Array.isArray(hiddenTokens) || hiddenTokens.length > MAX_HIDDEN_TOKENS) return null
  if (!hiddenTokens.every((token): token is string => typeof token === 'string' && isAddress(token))) return null
  const sent = Object.fromEntries(switches) as PrivacyUpdate['toggles']
  return { preset, toggles: sent, autoApprove, hiddenTokens: [...new Set(hiddenTokens)] }
}

export function updatePrivacy(db: Database, id: string, update: PrivacyUpdate): ProfileRow {
  return db
    .query('update profiles set preset = ?, toggles = ?, auto_approve = ?, hidden_tokens = ? where id = ? returning *')
    .get(
      update.preset,
      JSON.stringify(update.toggles),
      update.autoApprove ? 1 : 0,
      JSON.stringify(update.hiddenTokens),
      id,
    ) as ProfileRow
}

/** The metrics state of a wallet. Until the metrics engine writes a row, it is pending. */
export function readMetricsStatus(db: Database, owner: string): MetricsStatus {
  const row = db.query('select status from wallet_metrics_cache where address = ?').get(owner) as {
    status: MetricsStatus
  } | null
  return row?.status ?? 'pending'
}
