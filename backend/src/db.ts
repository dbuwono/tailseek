import { SQL, type TransactionSQL } from 'bun'
import { AsyncLocalStorage } from 'node:async_hooks'

/** Any handle: the pool or a transaction. A helper that only reads takes it, so it runs in or out of a write. */
export type Sql = SQL

declare const writeLock: unique symbol

/**
 * A transaction that holds the write lock. Only `write` makes one; a raw `db.begin` transaction lacks the brand. Thus
 * a function that takes `Tx` runs only under the lock, and a call from outside `write` does not compile.
 */
export type Tx = TransactionSQL & { readonly [writeLock]: true }

/**
 * Runs `run` in one transaction under the write lock, after every write that came before it. The transaction commits
 * when `run` resolves and rolls back when it throws. Inside `run`: only `tx` queries, then synchronous in-memory
 * steps (the live registry). After `write` resolves: socket sends, `metrics.start`, timers.
 */
/** `stuck` is true while one write has run for more than 3 times its time limit: its connection does not answer. */
export type Write = (<T>(run: (tx: Tx) => Promise<T>) => Promise<T>) & { stuck?: () => boolean }

export type Db = { db: Sql; write: Write; close: () => Promise<void> }

const WRITE_LOCK = 7_301
const MIGRATE_LOCK = 7_302

/** A write callback that holds the lock longer than this is rolled back, so one stuck write cannot stop all writes. */
const WRITE_TIMEOUT_MS = 5_000

/**
 * Session settings for every connection. A statement that runs 4 s (57014) or waits 4 s on a row lock (55P03) fails,
 * before the 5 s limit of a write, so a slow statement fails inside the write callback, before its in-memory steps. A
 * transaction left idle fails after 10 s (25P03), so a write that awaits the wrong handle fails, it does not hang.
 * They are startup parameters: use a direct or session-mode connection, not a transaction-mode pooler.
 */
const CONNECTION = { statement_timeout: '4s', lock_timeout: '4s', idle_in_transaction_session_timeout: '10s' }

/** The transactions of the writes that ran past their time limit. They roll back, so their in-memory steps must not run. */
const expired = new WeakSet<object>()

/**
 * Throws when the write of `tx` ran past its time limit. A live registry step calls it right before it changes
 * memory. The check and the step run in one synchronous block, so the step runs only while the write still holds
 * the lock, and a write that timed out and rolls back changes nothing in memory either.
 */
export function stillHeld(tx: Tx): void {
  if (expired.has(tx)) throw new Error('the write ran past its time limit: its in-memory step did not run')
}

/**
 * Opens the pool and makes the one `write` of this process. Every check-then-write runs alone, as it did on the
 * synchronous SQLite event loop, so the invariants of the routes hold without a lock plan per route. The lock has two
 * layers: an in-process FIFO queue keeps waiting writers off the pool (a waiting writer holds no connection), and
 * `pg_advisory_xact_lock` as the first statement keeps the rule across processes, such as the old and the new
 * container of a rolling deploy. Reads run on the pool, and the writes on a connection of their own.
 *
 * Measured (PG 18.1, Bun 1.3.3, 4-statement transactions): 0.66 ms with no lock, 0.80 ms with both layers. Ceiling:
 * about 1,250 write transactions a second for all writers together. Upgrade path: per-key advisory locks (room,
 * profile) taken in sorted key order. Call `migrate` before the server listens.
 */
export function createDb(
  url: string,
  options: { max?: number; connection?: Record<string, string>; writeTimeoutMs?: number } = {},
): Db {
  const open = (max: number) =>
    new SQL({
      url,
      max,
      // Docker Swarm's IPVS drops TCP idle past 900 s without a reset, so retire pooled sockets well before that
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

/**
 * The queue is a promise chain: each write starts when the one before it settles. The async-local mark makes a
 * `write` called inside an open write fail at once, because the inner call would wait forever on the outer one.
 * The server stops a slow statement or lock wait after 4 s and the callback after `timeoutMs`, so a write that runs 3
 * times its limit waits on a connection that does not answer: `stuck` tells `/health`, and every later write waits.
 */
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

/**
 * `up` when `select 1` answers within `ms`; `down` when it fails or throws before that (the database refuses);
 * `stuck` when it does not answer in time, and then the query is cancelled.
 */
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

/**
 * Rejects when `work` takes longer than `ms`, after `onLate` marks it. The work may go on, but its transaction is
 * rolled back, and `stillHeld` stops its in-memory steps.
 */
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

/**
 * Brings the schema to the last version in one transaction under the migrate lock. A second process that starts at
 * the same time waits on the lock, then finds every version applied. Postgres DDL is transactional, so a failed step
 * leaves the schema as it was. Each applied version keeps the SHA-256 of its text: a version edited after a database
 * applied it stops the boot. Append a version; never edit one.
 */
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

/**
 * The schema versions. Version 1 is the schema of the SQLite release in Postgres types:
 * - every text column is `collate "C"` (byte order), so SQL order and comparison match the JavaScript order that the
 *   cursors, `pairOf` and the leaderboard use, on any server locale. The two agree on ASCII text, which every
 *   compared key is (UUIDs, hex IDs, base58 addresses); above U+FFFF they differ;
 * - every JSON column is `json`, not `jsonb`: `json` keeps the text as written, so a stored blob comes back with its
 *   key order and the responses stay byte-identical (`jsonb` reorders keys). A check refuses a JSON string, the trace
 *   of a `JSON.stringify` parameter, which Bun.sql stores as a string;
 * - a closed room has no center: a check, so no close path can keep a position;
 * - `snapshot_rank` is the one definition of the rank that the room record compares;
 * - room centers are nullable because the backend deletes them when a room closes. No table holds a member position,
 *   a photo or an exact balance. Postgres has no `secure_delete`: an old row version with a center stays until
 *   autovacuum removes it, and in the WAL until it is recycled.
 * The tables: the spec (v0.2 section 6.3) plus `badges`, `quest_credits`, `room_visits` and the direct messages. A
 * direct message thread is one row per pair of profiles, the lower ID first, with the read mark of each side; each of
 * the two profiles deletes it by cascade, and the thread deletes its messages. Identity IDs are never given again.
 * `index_weeks` keeps the top 25 mints of each past IRL Index week, written once at the first request after the week:
 * one small row a week. `holdings_refreshed_at` and `list_rebuilt_at` keep the last wallet refresh and the last
 * rebuild for a new token, so their limits hold across a restart.
 * Migration 2: `push_tokens`, one row per phone, keyed by the FCM token, so a token belongs to one profile at a time;
 * the profile deletes its tokens by cascade.
 */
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

/**
 * The SQLSTATE of a Postgres error, or undefined for any other error. `app.ts` maps `23503` (a foreign key: the
 * profile of the request was deleted while it waited) to 401 `unauthorized`; every other code is a bug and gets 500.
 */
export const sqlState = (error: unknown): string | undefined =>
  error instanceof SQL.PostgresError ? error.errno : undefined
