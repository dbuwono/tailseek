import { SQL, type TransactionSQL } from 'bun'
import { AsyncLocalStorage } from 'node:async_hooks'

/** Read-only helpers accept either handle so callers can keep related reads inside a transaction. */
export type Sql = SQL

declare const writeLock: unique symbol

/** Brand locked transactions so code that depends on write serialization requires the lock at compile time. */
export type Tx = TransactionSQL & { readonly [writeLock]: true }

/** Send socket updates after commit so clients never see rolled-back data. */
export type Write = (<T>(run: (tx: Tx) => Promise<T>) => Promise<T>) & { stuck?: () => boolean }

export type Db = { db: Sql; write: Write; close: () => Promise<void> }

const WRITE_LOCK = 7_301
const MIGRATE_LOCK = 7_302

/** A write callback that holds the lock longer than this is rolled back, so one stuck write cannot stop all writes. */
const WRITE_TIMEOUT_MS = 5_000

/** Time out SQL before the write deadline so a slow statement fails before in-memory updates. */
const CONNECTION = { statement_timeout: '4s', lock_timeout: '4s', idle_in_transaction_session_timeout: '10s' }

/** Track timed-out writes so rolled-back transactions cannot still change the live registry. */
const expired = new WeakSet<object>()

/** Check the lock and update the registry synchronously so expiry cannot leave memory ahead of a rollback. */
export function stillHeld(tx: Tx): void {
  if (expired.has(tx)) throw new Error('the write ran past its time limit: its in-memory step did not run')
}

/** Queue writers before taking a connection and use an advisory lock to serialize writes across processes. */
export function createDb(
  url: string,
  options: { max?: number; connection?: Record<string, string>; writeTimeoutMs?: number } = {},
): Db {
  const open = (max: number) =>
    new SQL({
      url,
      max,
      // Retire idle connections early because Docker Swarm IPVS can silently drop them.
      idleTimeout: 60,
      maxLifetime: 600,
      connectionTimeout: 5,
      connection: { ...CONNECTION, ...options.connection },
    })
  const db = open(options.max ?? 10)
  // In a shared pool Bun 1.3 can run a read on a write's connection, which then never commits (oven-sh/bun#32004).
  const writer = open(1)
  return {
    db,
    write: createWrite(writer, options.writeTimeoutMs ?? WRITE_TIMEOUT_MS),
    close: async () => {
      await Promise.all([db.close(), writer.close()])
    },
  }
}

/** Reject nested writes because an inner write would wait forever for its outer transaction. */
function createWrite(db: Sql, timeoutMs: number): Write {
  const inside = new AsyncLocalStorage<{ open: boolean }>()
  let tail: Promise<unknown> = Promise.resolve()
  let started: number | null = null
  const write = <T>(run: (tx: Tx) => Promise<T>): Promise<T> => {
    if (inside.getStore()?.open) return Promise.reject(new Error('write() inside write(): pass tx to the helper'))
    const mark = { open: true }
    const once = () => {
      started = performance.now()
      return inside
        .run(mark, () =>
          db.begin(async (tx) => {
            await tx`select pg_advisory_xact_lock(${WRITE_LOCK})`
            return within(run(tx as Tx), timeoutMs, () => expired.add(tx))
          }),
        )
        .finally(() => {
          mark.open = false
          started = null
        }) as Promise<T>
    }
    const result = tail.then(once, once)
    tail = result.catch(() => {})
    return result
  }
  return Object.assign(write, { stuck: () => started !== null && performance.now() - started > timeoutMs * 3 })
}

export async function databaseState(db: Sql, ms: number): Promise<'up' | 'down' | 'stuck'> {
  let late = false
  try {
    const query = db`select 1`
    await within(query, ms, () => {
      late = true
      query.cancel()
    })
    return 'up'
  } catch {
    return late ? 'stuck' : 'down'
  }
}

/** Mark timed-out work so a callback that continues after rollback cannot change memory. */
function within<T>(work: Promise<T>, ms: number, onLate: () => void): Promise<T> {
  let timer: Timer | undefined
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      onLate()
      reject(new Error(`write held the lock for more than ${ms} ms`))
    }, ms)
  })
  return Promise.race([work, late]).finally(() => clearTimeout(timer))
}

const sha256 = (text: string) => new Bun.CryptoHasher('sha256').update(text).digest('hex')

/** Hash applied migrations so an edited migration cannot silently diverge from a deployed schema. */
export async function migrate(db: Sql): Promise<void> {
  await db.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(${MIGRATE_LOCK})`
    await tx`create table if not exists schema_migrations (
      version integer primary key, sha256 text not null, applied_at timestamptz not null default now())`
    const applied = await tx<{ version: number; sha256: string }[]>`select version, sha256 from schema_migrations`
    const known = new Map(applied.map((row) => [row.version, row.sha256]))
    for (const [index, step] of MIGRATIONS.entries()) {
      const version = index + 1
      const hash = sha256(step)
      if (known.has(version)) {
        if (known.get(version) !== hash) throw new Error(`migration ${version} was edited after a database applied it`)
        continue
      }
      await tx.unsafe(step)
      await tx`insert into schema_migrations (version, sha256) values (${version}, ${hash})`
    }
  })
}

/** Use byte-order collation for cursor parity and JSON storage to preserve the order of serialized keys. */
export const MIGRATIONS: readonly string[] = [
  `
create table profiles (
  id text collate "C" primary key,
  address text collate "C" not null unique,
  sgt_mint text collate "C" unique,
  skr_name text collate "C",
  preset text collate "C" not null default 'ghost' check (preset in ('ghost', 'social', 'open')),
  toggles json not null default '{}' check (json_typeof(toggles) = 'object'),
  auto_approve boolean not null default false,
  hidden_tokens json not null default '[]' check (json_typeof(hidden_tokens) = 'array'),
  demo boolean not null default false,
  holdings_refreshed_at timestamptz,
  list_rebuilt_at timestamptz,
  created_at timestamptz not null
);
create table sessions (
  token_hash text collate "C" primary key,
  profile_id text collate "C" not null references profiles (id) on delete cascade,
  expires_at timestamptz not null
);
create index sessions_by_profile on sessions (profile_id);
create index sessions_by_expiry on sessions (expires_at);
create table nonces (
  nonce text collate "C" primary key,
  address text collate "C" not null,
  payload json not null check (json_typeof(payload) = 'object'),
  expires_at timestamptz not null
);
create index nonces_by_address on nonces (address);
create index nonces_by_expiry on nonces (expires_at);
create table rooms (
  id text collate "C" primary key,
  host_profile_id text collate "C" not null,
  name text collate "C" not null,
  description text collate "C",
  lat double precision,
  lng double precision,
  radius_m integer not null check (radius_m between 50 and 500),
  is_public boolean not null,
  demo boolean not null default false,
  created_at timestamptz not null,
  closes_at timestamptz not null,
  closed_at timestamptz,
  check (closed_at is null or (lat is null and lng is null))
);
create index rooms_open_by_host on rooms (host_profile_id) where closed_at is null;
create index rooms_listed on rooms (created_at desc, id desc) where closed_at is null;
create index rooms_due on rooms (closes_at) where closed_at is null;
create table room_snapshots (
  room_id text collate "C" primary key references rooms (id),
  recorded_at timestamptz not null,
  data json not null check (json_typeof(data) = 'object')
);
create index room_snapshots_by_time on room_snapshots (recorded_at);
create function snapshot_rank(data json) returns integer language sql immutable as $$
  select (data->>'memberCount')::integer * 2
    + (json_array_length(data->'sharedBag') > 0 or data->>'roomPnlPct' is not null)::integer
$$;
create table waves (
  id text collate "C" primary key,
  room_id text collate "C" not null references rooms (id),
  from_profile_id text collate "C" not null references profiles (id) on delete cascade,
  to_profile_id text collate "C" not null references profiles (id) on delete cascade,
  status text collate "C" not null,
  created_at timestamptz not null
);
create index waves_by_pair on waves (room_id, from_profile_id, to_profile_id);
create index waves_by_from on waves (from_profile_id, created_at);
create index waves_by_to on waves (to_profile_id);
create table handshakes (
  id text collate "C" primary key,
  wave_id text collate "C" not null unique,
  room_id text collate "C" not null,
  profile_a text collate "C" references profiles (id) on delete set null,
  profile_b text collate "C" references profiles (id) on delete set null,
  salt text collate "C" not null,
  memo text collate "C" not null,
  signature_a text collate "C" unique,
  signature_b text collate "C" unique,
  status text collate "C" not null,
  created_at timestamptz not null
);
create index handshakes_by_room on handshakes (room_id, status);
create index handshakes_by_a on handshakes (profile_a, status);
create index handshakes_by_b on handshakes (profile_b, status);
create table reports (
  id integer generated always as identity primary key,
  reporter_profile_id text collate "C" not null references profiles (id) on delete cascade,
  target_address text collate "C" not null,
  room_id text collate "C",
  reason text collate "C" not null,
  created_at timestamptz not null,
  unique (reporter_profile_id, target_address)
);
create table blocks (
  blocker_profile_id text collate "C" not null references profiles (id) on delete cascade,
  blocked_address text collate "C" not null,
  created_at timestamptz not null,
  primary key (blocker_profile_id, blocked_address)
);
create index blocks_by_address on blocks (blocked_address);
create table wallet_metrics_cache (
  address text collate "C" primary key,
  status text collate "C" not null,
  data json not null check (json_typeof(data) = 'object'),
  fetched_at timestamptz not null
);
create index wallet_metrics_cache_by_time on wallet_metrics_cache (fetched_at);
create table token_cache (
  key text collate "C" primary key,
  data json not null check (json_typeof(data) in ('object', 'array')),
  expires_at timestamptz not null
);
create index token_cache_by_expiry on token_cache (expires_at);
create table quest_credits (
  profile_id text collate "C" not null references profiles (id) on delete cascade,
  room_id text collate "C" not null,
  quest_id text collate "C" not null,
  other_profile_id text collate "C" not null,
  created_at timestamptz not null,
  primary key (profile_id, room_id, quest_id, other_profile_id)
);
create index quest_credits_by_other on quest_credits (other_profile_id);
create table room_visits (
  profile_id text collate "C" not null references profiles (id) on delete cascade,
  room_id text collate "C" not null references rooms (id),
  first_joined_at timestamptz not null,
  last_preset text collate "C" not null check (last_preset in ('ghost', 'social', 'open')),
  primary key (profile_id, room_id)
);
create index room_visits_by_room on room_visits (room_id);
create table badges (
  profile_id text collate "C" not null references profiles (id) on delete cascade,
  badge_id text collate "C" not null,
  earned_at timestamptz not null,
  primary key (profile_id, badge_id)
);
create table index_weeks (
  week text collate "C" primary key,
  tokens text not null,
  demo boolean not null
);
create table dm_threads (
  id integer generated always as identity primary key,
  profile_low text collate "C" not null references profiles (id) on delete cascade,
  profile_high text collate "C" not null references profiles (id) on delete cascade,
  last_message_id integer not null default 0,
  low_read_id integer not null default 0,
  high_read_id integer not null default 0,
  check (profile_low < profile_high),
  unique (profile_low, profile_high)
);
create index dm_threads_by_high on dm_threads (profile_high);
create table dm_messages (
  id integer generated always as identity primary key,
  thread_id integer not null references dm_threads (id) on delete cascade,
  sender_id text collate "C" not null,
  client_id text collate "C" not null,
  body text collate "C" not null,
  created_at timestamptz not null,
  unique (thread_id, sender_id, client_id)
);
create index dm_messages_by_thread on dm_messages (thread_id, id);
create index dm_messages_by_sender on dm_messages (sender_id, created_at);
`,
  `
create table push_tokens (
  token text collate "C" primary key,
  profile_id text collate "C" not null references profiles (id) on delete cascade,
  updated_at timestamptz not null
);
create index push_tokens_by_profile on push_tokens (profile_id, updated_at);
`,
]

export const sqlState = (error: unknown): string | undefined =>
  error instanceof SQL.PostgresError ? error.errno : undefined
