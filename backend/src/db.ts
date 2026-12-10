import { Database } from 'bun:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

/**
 * The tables of the spec (v0.2 section 6.3) plus `badges`, `quest_credits` and the direct messages. Room centers are
 * nullable because the backend deletes them when a room closes. No table holds a member position, a photo or an exact
 * balance.
 * `wallet_metrics_cache` holds per token only shares and metrics; its two USD sums (the value and the unrealized PnL
 * of the tokens with a PnL row) feed the room PnL. The two cache indexes serve the delete of old rows on each write.
 * The three handshake indexes serve the leaderboard of a room and the count of the completed handshakes of a profile,
 * which grow with every room. `room_visits` keeps who joined which room, with the preset of the last join or privacy
 * change, for the network, the profile events and the recap. A direct message thread is one row per pair of profiles,
 * the lower profile ID first, with the read mark of each side. Each of the two profiles deletes the thread by cascade,
 * and the thread deletes its messages. A message is unique per thread, sender and the sender's client ID: the retry key.
 * Message IDs use `autoincrement`, so an ID freed by a delete is never given again.
 * `index_weeks` keeps the top 25 mints of each past IRL Index week, written once at the first request after the
 * week: one small row a week.
 */
const SCHEMA = `
create table if not exists profiles (
  id text primary key,
  address text not null unique,
  sgt_mint text unique,
  skr_name text,
  preset text not null default 'ghost' check (preset in ('ghost', 'social', 'open')),
  toggles text not null default '{}',
  auto_approve integer not null default 0,
  hidden_tokens text not null default '[]',
  created_at text not null
);
create table if not exists sessions (
  token_hash text primary key,
  profile_id text not null references profiles (id) on delete cascade,
  expires_at text not null
);
create table if not exists nonces (
  nonce text primary key,
  address text not null,
  payload text not null,
  expires_at text not null
);
create table if not exists rooms (
  id text primary key,
  host_profile_id text not null,
  name text not null,
  lat real,
  lng real,
  radius_m integer not null check (radius_m between 50 and 500),
  is_public integer not null,
  created_at text not null,
  closes_at text not null,
  closed_at text
);
create index if not exists rooms_by_host on rooms (host_profile_id, closed_at);
create index if not exists rooms_open on rooms (closed_at, is_public, created_at);
create table if not exists room_snapshots (
  room_id text primary key references rooms (id),
  recorded_at text not null,
  data text not null
);
create table if not exists waves (
  id text primary key,
  room_id text not null references rooms (id),
  from_profile_id text not null references profiles (id) on delete cascade,
  to_profile_id text not null references profiles (id) on delete cascade,
  status text not null,
  created_at text not null
);
create table if not exists handshakes (
  id text primary key,
  wave_id text not null unique,
  room_id text not null,
  profile_a text references profiles (id) on delete set null,
  profile_b text references profiles (id) on delete set null,
  salt text not null,
  memo text not null,
  signature_a text unique,
  signature_b text unique,
  status text not null,
  created_at text not null
);
create index if not exists handshakes_by_room on handshakes (room_id, status);
create index if not exists handshakes_by_a on handshakes (profile_a, status);
create index if not exists handshakes_by_b on handshakes (profile_b, status);
create table if not exists reports (
  id integer primary key,
  reporter_profile_id text not null references profiles (id) on delete cascade,
  target_address text not null,
  room_id text,
  reason text not null,
  created_at text not null
);
create unique index if not exists reports_one_per_target on reports (reporter_profile_id, target_address);
create table if not exists blocks (
  blocker_profile_id text not null references profiles (id) on delete cascade,
  blocked_address text not null,
  created_at text not null,
  primary key (blocker_profile_id, blocked_address)
);
create table if not exists wallet_metrics_cache (
  address text primary key,
  status text not null,
  data text not null,
  fetched_at text not null
);
create index if not exists wallet_metrics_cache_fetched_at on wallet_metrics_cache (fetched_at);
create table if not exists token_cache (
  key text primary key,
  data text not null,
  expires_at text not null
);
create index if not exists token_cache_expires_at on token_cache (expires_at);
create table if not exists quest_credits (
  profile_id text not null references profiles (id) on delete cascade,
  room_id text not null,
  quest_id text not null,
  other_profile_id text not null,
  created_at text not null,
  primary key (profile_id, room_id, quest_id, other_profile_id)
);
create table if not exists room_visits (
  profile_id text not null references profiles (id) on delete cascade,
  room_id text not null references rooms (id),
  first_joined_at text not null,
  last_preset text not null check (last_preset in ('ghost', 'social', 'open')),
  primary key (profile_id, room_id)
);
create index if not exists room_visits_by_room on room_visits (room_id);
create table if not exists badges (
  profile_id text not null references profiles (id) on delete cascade,
  badge_id text not null,
  earned_at text not null,
  primary key (profile_id, badge_id)
);
create table if not exists index_weeks (
  week text primary key,
  tokens text not null,
  demo integer not null
);
create table if not exists dm_threads (
  id integer primary key,
  profile_low text not null references profiles (id) on delete cascade,
  profile_high text not null references profiles (id) on delete cascade,
  last_message_id integer not null default 0,
  low_read_id integer not null default 0,
  high_read_id integer not null default 0,
  check (profile_low < profile_high),
  unique (profile_low, profile_high)
);
create index if not exists dm_threads_by_high on dm_threads (profile_high);
create table if not exists dm_messages (
  id integer primary key autoincrement,
  thread_id integer not null references dm_threads (id) on delete cascade,
  sender_id text not null,
  client_id text not null,
  body text not null,
  created_at text not null,
  unique (thread_id, sender_id, client_id)
);
create index if not exists dm_messages_by_thread on dm_messages (thread_id, id);
create index if not exists dm_messages_by_sender on dm_messages (sender_id, created_at);
`

/** Columns added after the first release: each is added to a database that does not have it yet. */
const COLUMNS: [table: string, column: string, definition: string][] = [
  ['profiles', 'demo', 'integer not null default 0'],
  ['rooms', 'demo', 'integer not null default 0'],
  ['rooms', 'description', 'text'],
  ['profiles', 'holdings_refreshed_at', 'text'],
  ['profiles', 'list_rebuilt_at', 'text'],
]

/**
 * Opens SQLite with WAL and foreign keys, and creates the tables that do not exist yet. `secure_delete` zeroes the old
 * bytes of a deleted value, such as a room center, in the database file. Ceiling: an old copy can stay in the WAL file
 * until a checkpoint writes over it.
 */
export function openDb(path: string): Database {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new Database(path, { create: true, strict: true })
  db.run('pragma journal_mode = wal')
  db.run('pragma foreign_keys = on')
  db.run('pragma secure_delete = on')
  db.run(SCHEMA)
  for (const [table, column, definition] of COLUMNS)
    if (!db.query(`select 1 from pragma_table_info('${table}') where name = ?`).get(column))
      db.run(`alter table ${table} add column ${column} ${definition}`)
  return db
}
