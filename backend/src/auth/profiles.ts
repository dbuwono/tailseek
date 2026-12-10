import { isAddress } from '@solana/kit'
import { PRESET_TOGGLES, PRIVACY_FIELDS, type Preset, type PrivacyUpdate, type Profile } from '@tailseek/sdk'

import type { Identity } from '../chain'
import type { Tx } from '../db'
import { iso } from '../http'

export type ProfileRow = {
  id: string
  address: string
  sgt_mint: string | null
  skr_name: string | null
  preset: Preset
  toggles: Partial<Profile['toggles']>
  auto_approve: boolean
  hidden_tokens: string[]
  demo: boolean
  created_at: Date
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
    toggles: { ...PRESET_TOGGLES[row.preset], ...row.toggles },
    autoApprove: row.auto_approve,
    hiddenTokens: row.hidden_tokens,
  }
}

/**
 * Finds or creates the profile of a wallet and stores what the chain says about it, in one transaction. A field the
 * chain could not read (undefined) keeps its stored value. One Genesis Token mint verifies one profile: the mint is
 * first taken from any other profile, so the unique column never fails. `displaced` names those profiles. With
 * `create` false a missing profile stays missing and the result is null: a deleted account stays deleted.
 */
export async function signInProfile(
  tx: Tx,
  owner: string,
  identity: Identity,
  now: number,
  create = true,
): Promise<{ profile: ProfileRow; displaced: string[] } | null> {
  if (create)
    await tx`insert into profiles (id, address, created_at) values (${crypto.randomUUID()}, ${owner}, ${iso(now)})
             on conflict (address) do nothing`
  const [found] = await tx<{ id: string }[]>`select id from profiles where address = ${owner}`
  if (!found) return null
  const displaced = identity.sgtMint
    ? (
        await tx<{ id: string }[]>`
          update profiles set sgt_mint = null where sgt_mint = ${identity.sgtMint} and address <> ${owner} returning id`
      ).map((row) => row.id)
    : []
  if (identity.sgtMint !== undefined)
    await tx`update profiles set sgt_mint = ${identity.sgtMint} where address = ${owner}`
  if (identity.skrName !== undefined)
    await tx`update profiles set skr_name = ${identity.skrName} where address = ${owner}`
  const [profile] = await tx<ProfileRow[]>`select * from profiles where address = ${owner}`
  return { profile: profile!, displaced }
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

/** Stores a checked privacy update. Null when the profile is gone. */
export async function updatePrivacy(tx: Tx, id: string, update: PrivacyUpdate): Promise<ProfileRow | null> {
  const [row] = await tx<ProfileRow[]>`
    update profiles set preset = ${update.preset}, toggles = ${update.toggles}, auto_approve = ${update.autoApprove},
      hidden_tokens = ${update.hiddenTokens}
    where id = ${id} returning *`
  return row ?? null
}
