# Tailseek Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Tailseek Android app and its backend from `docs/SPEC.md`, and submit to the Seeker track before
2026-12-15 23:59 UTC.

**Architecture:** `backend/` is one Bun + Hono process: REST and WebSocket through `Bun.serve`, SQLite through
`bun:sqlite`, room members and coordinates in memory. `app/` is the `expo-kit-wallet` Expo app; it talks only to the
backend for data, and to the wallet for signatures. `docs/SPEC.md` section 7 is the contract between them.

**Tech Stack:** Bun 1.x, Hono 4, `bun:sqlite`, `@solana/kit`, `@solana/wallet-standard-util`,
`@solana-mobile/skr-genesis-token`, `@solana-mobile/skr-domain`; Expo SDK 58, React Native 0.88,
`@wallet-ui/react-native-kit`, HeroUI Native + Uniwind, `expo-location`, `expo-camera`, `expo-haptics`.

**Spec:** `docs/SPEC.md`. Read it before any task. This plan adds decisions; it does not repeat the spec.

**Owners:** tasks `B*` belong to the backend owner, tasks `A*` to Dicky, tasks `C*` to the person named in the task.

## Global Constraints

- Deadline: 2026-12-15 23:59 UTC (2026-12-16 06:59 WIB). Internal target: submit by 2026-12-15 22:00 WIB.
- The Coingecko key is only in `backend/.env` and the host environment. Never in `app/`, never in git.
- Every screen that shows Coingecko data shows "Powered by Coingecko API", linked to `https://www.coingecko.com/en/api/`.
- Transactions (memo, tip) go to devnet. Reads (holdings, Genesis Token, .skr) come from mainnet.
- Room radius 50 to 500 m. A room closes 12 hours after creation. Room IDs are 128-bit random values.
- Heartbeat every 30 s with `inside` and no coordinates. A member without a heartbeat for 5 min is removed.
- A token appears in aggregates only with at least 3 holders. Value aggregates need at least 3 members.
- Value buckets: `<$100`, `$100–1K`, `$1K–10K`, `$10K–100K`, `$100K+`.
- Hard locks: exact balances, exact USD values, coordinates outside the same room, any data after the room closes.
- `pulse` at most every 5 s. At most 100 tokens per Coingecko WebSocket. The backend makes at most 400 Coingecko
  calls per minute.
- A wave expires after 10 min. A user has at most 5 pending waves.
- Handshake memo: `lt1:` + hex `sha256(roomId|pubkeyA|pubkeyB|salt)`, pubkeys sorted. Memo program
  `MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`.
- SIWS nonce: made on the server, single use, 5 min. Session token: 24 h.
- `CONTRIBUTING.md` rules: a branch and a pull request per task, Conventional Commits, no AI attribution.
- `backend/` code: no comments inside function bodies; a docblock above a declaration is the only comment.

## Review Focus

1. **Indoor GPS at the venue.** Indoors, accuracy is often 20 to 60 m. Expected: a person inside the radius can join.
   Rule: `coarse_location` when `accuracyM > 100`; inside when `distance <= radiusM + accuracyM`. Test in B3.
2. **Server restart.** Members live in memory, so a restart empties every room. Expected: the app rejoins without
   user action. Rule: a `hb` from a profile that is not a member gets `{ t: "removed", reason: "timeout" }`, and the
   app answers `removed` with a new join. Tests in B3 and A5.
3. **Coingecko failure** (429, 5xx, timeout). Expected: join and the room still work; the card shows what it has.
   Rule: metrics return `metricsStatus: "partial"`; a join never fails because of metrics. Test in B4.
4. **One wallet on two phones in the same room.** Expected: the room counts one person. Rule: one membership per
   profile per room; a second join replaces the first. Test in B3.
5. **Replayed handshake transaction.** Expected: a signature counts once, and only for its signer. Rule: a used
   signature gets `409 tx_used`; a signature whose signer is not the caller gets `400 wrong_signer`. Test in B6.

## Schedule

| Date (WIB) | Backend (B, C1, C4)                          | App (A, C2)                                  |
| ---------- | -------------------------------------------- | -------------------------------------------- |
| 12-08      | B0 data gate, B1 scaffold and contract       | A1 dev build and Fake Wallet                 |
| 12-09      | B2 auth, B3 rooms and presence               | A2 sign-in, A3 create and join               |
| 12-10      | B4 metrics engine; domain decided (SPEC §12) | A4 presets, A5 room screen, A6 presence      |
| 12-11      | B5 Room Pulse, B6 waves and handshake        | A7 wave, A8 handshake                        |
| 12-12      | B7 safety, snapshots, legal; C1 deploy       | A9 safety, A10 spectate and My card; C2 v0.1 |
| 12-13–14   | C3 meetup and recording, fixes               | C3 meetup and recording, fixes               |
| 12-15      | C4 README, video, repo public, submit        | C2 final APK                                 |

Cut order if a day slips (SPEC §2.1): A11 first, then Whale Badge in B4, then nothing else.

## File Structure

```
backend/
  package.json, tsconfig.json, Dockerfile, .env.example, .gitignore
  scripts/data-gate.ts         B0, a measurement script, not part of the server
  src/index.ts                 Bun.serve: Hono fetch + WebSocket
  src/app.ts                   createApp(deps): routes, body limit, rate limit, error shape
  src/env.ts                   loadEnv(): typed environment, throws on a missing key
  src/db.ts, src/schema.sql    openDb(path): SQLite with the 11 tables of SPEC §6.3
  src/contract.ts              section 7 types; identical copy in app/src/features/api/util/contract.ts
  src/chain.ts                 mainnet and devnet RPC, Genesis Token and .skr reads
  src/auth/                    siws.ts, sessions.ts, profiles.ts, routes.ts
  src/rooms/                   geo.ts, join-check.ts, store.ts, registry.ts, aggregates.ts, visibility.ts, routes.ts
  src/ws/hub.ts                profile → socket map, room broadcast, message parsing
  src/metrics/                 coingecko.ts, metrics.ts, card.ts, routes.ts
  src/pulse/                   pulse.ts, cg-stream.ts
  src/social/                  waves.ts, handshake.ts, photos.ts, routes.ts
  src/safety/                  safety.ts, snapshots.ts, legal.ts, routes.ts
app/src/features/
  api/        util/contract.ts, data-access/api-client.ts, data-access/use-room-socket.ts
  auth/       data-access/use-session.ts, util/serialize-sign-in-output.ts, auth-feature-sign-in.tsx
  rooms/      util/room-url.ts, util/join-errors.ts, util/geo.ts, data-access/use-presence.ts,
              rooms-feature-create.tsx, rooms-feature-join.tsx, rooms-feature-room.tsx, ui/*
  privacy/    util/privacy-fields.ts, privacy-feature-customize.tsx
  social/     util/find-memo-signature.ts, social-feature-wave.tsx, social-feature-handshake.tsx
  card/       card-feature-me.tsx, card-feature-spectate.tsx, ui/coingecko-attribution.tsx
```

Backend tests sit next to the code as `*.test.ts` and run with `bun test`. App tests sit next to `util/` files as
`*.test.ts`, import by relative path with the `.ts` extension, and run with `npm test` in `app/`.

---

## Part B: Backend

### Task B0: Day-1 data gate

**Files:** Create `backend/scripts/data-gate.ts`. Modify `docs/SPEC.md` §5.4 (results).

This is a measurement, not product code, so it has no unit test. Bun reads `backend/.env` by itself.

- [ ] **Step 1:** Write `data-gate.ts <address> <address> <address>`. For each wallet it calls, with header
      `x-cg-pro-api-key`: `/onchain/wallets/{a}/balances?networks=solana&sort=value_usd_desc`,
      `/onchain/wallets/{a}/pnl?networks=solana`, then `/onchain/networks/solana/wallets/{a}/trades` and `/transfers`
      for 12 windows of 30 days back from now. Check the unit of `from`/`to` in the Coingecko docs before the run.
- [ ] **Step 2:** Print one Markdown row per wallet: earliest trade date, earliest transfer date, holdings count,
      calls used, seconds used, tokens with `average_buy_price_usd: null`.
- [ ] **Step 3:** Run `cd backend && bun scripts/data-gate.ts <3 team wallets older than 12 months>`. Compare one
      token's average buy price per wallet against the owner's own record.
- [ ] **Step 4:** Decide with the SPEC §5.4 rules: full set, full set with a shorter `hold_days` cap, or the reduced
      set. Write the table and the decision into SPEC §5.4.
- [ ] **Step 5:** Commit `feat(backend): add the day-1 data gate script` and
      `docs(spec): record the data gate result`, then open the pull request.

### Task B1: Backend scaffold, contract and CI

**Files:** Create the `backend/` files above except the feature folders; `app/src/features/api/util/contract.ts`.
Modify `.github/workflows/main.yml`.

**Interfaces:**

- Produces: `loadEnv(source?: Record<string, string | undefined>): Env`;
  `openDb(path: string): Database`; `createApp(deps: Deps): Hono` with `Deps = { env, db, chain, cg, hub, now }`;
  `contract.ts` exports `Preset`, `PrivacyField`, `Toggles`, `Profile`, `Room`, `Aggregates`, `VisibleMember`,
  `Card`, `Holding`, `Tier`, `JoinError`, `ApiErrorCode`, `WsClientMessage`, `WsServerMessage`, with fields exactly as
  SPEC §7, and two constants that both folders use: `PRIVACY_FIELDS` (`token`, `portfolioPct`, `holdDays`, `tier`,
  `drawdown`, `vsEntry`, `dipBuyer`, `neverSold`, `narrativeDna`, `skrName`, `valueRange`, `photo`, `meetPoint`, `pin`)
  and `PRESET_TOGGLES: Record<Preset, Toggles>`.

- [ ] **Step 1: Write the failing tests**

```ts
test('loadEnv names the missing key', () => {
  expect(() => loadEnv({})).toThrow('COINGECKO_API_KEY')
})
test('openDb creates the 11 tables', () => {
  const names = openDb(':memory:').query("select name from sqlite_master where type='table'").all()
  expect(names.length).toBe(11)
})
test('120 requests from one IP in one minute pass and the 121st gets 429 rate_limited', async () => {})
test('a body over 16 KB gets 413', async () => {})
test('PRESET_TOGGLES: ghost all off; social on except skrName, valueRange, photo, meetPoint, pin; open all on', () => {})
```

- [ ] **Step 2:** Run `cd backend && bun test`. Expected: 5 FAIL.
- [ ] **Step 3:** Implement. `package.json` name `tailseek-backend`, `"type": "module"`, scripts `dev`
      (`bun --watch src/index.ts`), `start`, `test` (`bun test`), `typecheck` (`tsc --noEmit`),
      `format:check` (`prettier --check .`), `ci` (all three). Required env: `COINGECKO_API_KEY`,
      `SOLANA_MAINNET_RPC_URL`, `SOLANA_DEVNET_RPC_URL`, `PUBLIC_BASE_URL`, `SESSION_SECRET`; optional `DEVNET_TIP_MINT`,
      `DB_PATH` (default `./data/tailseek.db`), `PORT` (default `8787`). Rate limit: a fixed 60 s window per IP and per
      session token, 120 requests, in a `Map`; not `hono-rate-limiter` (pre-1.0, per the Solana Mobile server guide).
      Body limit 16 KB with `hono/body-limit`, 2 MB on the photo route. Errors return `{ error, message }`. The request
      log writes method, path, status and time only, never a body. Dockerfile: `oven/bun:1`, production install,
      `VOLUME /data`, `CMD ["bun", "src/index.ts"]`.
- [ ] **Step 4:** Add the CI job `backend`: `oven-sh/setup-bun@v2`, working directory `backend`,
      `bun install --frozen-lockfile`, `bun run ci`. Add to the `commits` job:
      `cmp backend/src/contract.ts app/src/features/api/util/contract.ts`, so the two copies cannot drift.
- [ ] **Step 5:** Run `bun test` (5 PASS) and `bun run ci`. Commit `feat(backend): scaffold the Bun + Hono service`
      and `ci(backend): add the backend job and the contract check`. Dicky approves the PR, because `contract.ts`
      freezes SPEC §7.

### Task B2: Sign-in, sessions, Genesis Token, .skr

**Files:** Create `backend/src/chain.ts`, `backend/src/auth/{siws,sessions,profiles,routes}.ts` and tests.

**Interfaces:**

- Consumes: `Deps` from B1.
- Produces: `issueSignIn(db, address: string, env, now: Date): SignInInput`;
  `verifySiws(issued: SignInInput, output: { address: string; signature: number[]; signedMessage: number[] }): boolean`;
  `createSession(db, profileId: string, now: Date): string`; `readSession(db, token: string, now: Date): Session | null`;
  `requireSession` Hono middleware that sets `c.var.profile`; `chain.readIdentity(address): Promise<{ sgtMint: string | null; skrName: string | null }>`.

- [ ] **Step 1: Write the failing tests** (`auth/routes.test.ts`, with a stub `chain` and a real Ed25519 key that
      signs the text from `createSignInMessage` of `@solana/wallet-standard-util`):
  - `verify with a valid signature returns a token and the profile` → 200, `profile.verified === true` when the stub
    returns an SGT mint.
  - `a used nonce gets 401 nonce_used`.
  - `a nonce older than 5 minutes gets 401 nonce_expired` (clock + 300_001 ms).
  - `a signature from another key for the same address gets 401 bad_signature`.
  - `a 63-byte signature gets 400 bad_request`.
  - `the SGT mint moves: profile A loses verified when profile B signs in with the same mint`.
  - `a session older than 24 hours gets 401 session_expired`.
- [ ] **Step 2:** Run `bun test src/auth`. Expected: FAIL.
- [ ] **Step 3:** Implement. `issueSignIn` sets `domain` to the host of `PUBLIC_BASE_URL`, `uri` to `PUBLIC_BASE_URL`,
      `statement: "Sign in to Tailseek"`, `version: "1"`, a 16-byte hex nonce, `issuedAt`, `expirationTime` (+5 min),
      and stores the whole payload in `nonces`. `/auth/verify` finds the stored payload by `signInInput.nonce` and
      uses only the stored copy; `verifySiws` follows the Solana Mobile Genesis Token guide (shape checks, key from the
      address). Tokens: 32 random bytes, base64url; the database keeps only `sha256(token)`. `readIdentity` uses
      `getSeekerGenesisTokens` and `getPrimarySkrDomain` on the mainnet RPC. `GET /me` returns
      `{ profile, metricsStatus }`.
- [ ] **Step 4:** Run `bun test src/auth`. Expected: 7 PASS. Commit `feat(auth): add SIWS sign-in and sessions`.

### Task B3: Rooms, join check, presence, WebSocket

**Files:** Create `backend/src/rooms/*`, `backend/src/ws/hub.ts` and tests.

**Interfaces:**

- Produces: `distanceM(a: LatLng, b: LatLng): number`; `offsetM(center: LatLng, p: LatLng): { dxM: number; dyM: number }`;
  `checkJoin(fix: Fix, room: Room, now: Date): JoinError | null` with
  `JoinError = 'room_closed' | 'mocked_location' | 'coarse_location' | 'outside_radius'`;
  `RoomRegistry` with `join(roomId, member)`, `leave(roomId, profileId)`, `heartbeat(roomId, profileId, inside, now)`,
  `sweep(now): Removal[]`, `members(roomId): Member[]`; `computeAggregates(members: MemberMetrics[]): Aggregates`;
  `visibleMember(viewer: Viewer, target: Member): VisibleMember | null`; `Hub.send(profileId, msg)`,
  `Hub.broadcast(roomId, msg)`.

- [ ] **Step 1: Write the failing tests**

```ts
test('100 m south is 100 m', () => {
  expect(distanceM({ lat: -6.2, lng: 106.8166 }, { lat: -6.2009, lng: 106.8166 })).toBeCloseTo(100, -1)
})
test('join check order and indoor rule', () => {
  const room = { center: { lat: -6.2, lng: 106.8166 }, radiusM: 50, closesAt: later }
  expect(checkJoin({ ...at(80), accuracyM: 40, mocked: false }, room, now)).toBeNull()
  expect(checkJoin({ ...at(80), accuracyM: 20, mocked: false }, room, now)).toBe('outside_radius')
  expect(checkJoin({ ...at(10), accuracyM: 101, mocked: false }, room, now)).toBe('coarse_location')
  expect(checkJoin({ ...at(10), accuracyM: 5, mocked: true }, room, now)).toBe('mocked_location')
  expect(checkJoin({ ...at(10), accuracyM: 5, mocked: false }, { ...room, closesAt: now }, now)).toBe('room_closed')
})
test('a radius of 49 or 501 gets 400 bad_radius', async () => {})
test('a second join of the same profile keeps one member', () => {})
test('no heartbeat for 300_001 ms removes the member with reason timeout', () => {})
test('hb from a profile that is not a member gets removed with reason timeout', async () => {})
test('a token with 2 holders is not in sharedBag; a room of 2 has roomPnlPct null', () => {})
test(
  'visibility follows SPEC 5.3: ghost → null; unverified viewer of open → social fields only;' +
    ' verified viewer of open with pin on → no valueRange; blocked pair → null',
  () => {},
)
test('the join request body never reaches the log or the database', async () => {})
test('PUT /me/privacy stores preset, toggles and autoApprove; a missing toggle takes the PRESET_TOGGLES value', async () => {})
```

- [ ] **Step 2:** Run `bun test src/rooms src/ws`. Expected: FAIL.
- [ ] **Step 3:** Implement. Room ID: 16 random bytes, hex. `closesAt = createdAt + 12 h`. `/rooms/:id/close` (host
      only) and the sweep at `closesAt` delete the center (`lat`/`lng` set to null) and send
      `removed{reason:"closed"}`. The sweep runs every 30 s. `POST /rooms/:id/join` requires `preset`; the coordinates
      live only inside the request handler. On every change the hub sends `{ t: "room", aggregates, members }`, where
      each viewer gets its own `visibleMember` list. The room URL is `${PUBLIC_BASE_URL}/r/${roomId}`. This task also owns `PUT /me/privacy` and
      `GET /rooms/:id/members/:address`, which returns `visibleMember` for the caller.
- [ ] **Step 4:** Run `bun test`. Expected: all PASS. Commit `feat(rooms): add rooms, join check and presence`.

### Task B4: Metrics engine and My card

**Files:** Create `backend/src/metrics/*` and tests.

**Interfaces:**

- Produces: `createCoinGecko({ apiKey, fetch, now }): CoinGecko` with `walletBalances`, `walletPnl`,
  `walletTrades(address, from, to)`, `walletTransfers(address, from, to)`, `tokenOhlcvDay`, `tokenInfo`, `topHolders`,
  `global`; pure functions `holdDays`, `drawdownSurvived`, `portfolioPct`, `vsEntry`, `dipBuyer`, `neverSold`,
  `narrativeDna`, `tier`, `valueBucket`; `buildCard(address: string, deps): Promise<Card>`; `GET /me/card`.

If B0 chose the reduced set, implement only `portfolioPct`, `vsEntry`, `neverSold`, `narrativeDna`, the reduced tiers
of SPEC §5.4 and no trade scan.

- [ ] **Step 1: Write the failing tests**

```ts
test('hold_days caps at 365', () => expect(holdDays([daysAgo(412)], now)).toBe(365))
test('tiers', () => {
  expect(tier({ holdDays: 180, drawdown: 0.5, neverSold: true, paper: false })).toBe('diamond')
  expect(tier({ holdDays: 179, drawdown: 0.9, neverSold: true, paper: false })).toBe('rock')
  expect(tier({ holdDays: 29, drawdown: 0, neverSold: true, paper: false })).toBe('tourist')
  expect(tier({ holdDays: 400, drawdown: 0.6, neverSold: false, paper: true })).toBe('paper')
})
test('vs_entry is null without buys', () => expect(vsEntry(2, null)).toBeNull())
test('narrative DNA weights by value, top 3', () => {
  expect(narrativeDna(sample)).toEqual([
    { category: 'Meme', pct: 62 },
    { category: 'AI', pct: 25 },
    { category: 'DePIN', pct: 13 },
  ])
})
test('value buckets', () => {
  expect([99, 100, 999, 1000, 99_999, 100_000].map(valueBucket)).toEqual([
    '<$100',
    '$100–1K',
    '$100–1K',
    '$1K–10K',
    '$10K–100K',
    '$100K+',
  ])
})
test('the client sends x-cg-pro-api-key and waits after 400 calls in one minute', async () => {})
test('a 429 from Coingecko gives metricsStatus partial and the join still returns 200', async () => {})
test('a wallet with no holdings gives an empty card with metricsStatus ready', async () => {})
```

- [ ] **Step 2:** Run `bun test src/metrics`. Expected: FAIL.
- [ ] **Step 3:** Implement with the SPEC §5.4 definitions. Cache wallet metrics 15 min in `wallet_metrics_cache`, and
      token calls in `token_cache` (OHLCV 1 h, info 24 h, top holders 1 h, global 10 min). The trade scan runs after
      the join; until it ends, `metricsStatus` is `"pending"`. `whale_rank` (goal 14) waits until B1–B7 and A1–A10
      work.
- [ ] **Step 4:** Run `bun test`. Expected: all PASS. Commit `feat(metrics): add the conviction metrics and My card`.

### Task B5: Room Pulse

**Files:** Create `backend/src/pulse/pulse.ts`, `backend/src/pulse/cg-stream.ts` and tests.

**Interfaces:** Produces `bagValue(amounts: Map<string, number>, prices: Map<string, number>): number`;
`pulsePct(openValue: number, nowValue: number): number`; `createPulse({ hub, stream, now })` with `track(roomId, amounts)`
and `untrack(roomId)`.

- [ ] **Step 1: Write the failing tests:** `pulsePct(100, 103.5) === 3.5`; two price ticks 4 s apart give one `pulse`
      message, a tick at 5 s gives the second; the union of tracked tokens never sends more than 100 per socket.
- [ ] **Step 2:** Run `bun test src/pulse`. Expected: FAIL.
- [ ] **Step 3:** Implement. `cg-stream.ts` keeps one WebSocket to the Coingecko stream, channel
      `OnchainSimpleTokenPrice` (G1); take the URL and the subscribe message from `docs.coingecko.com` (WebSocket
      section). It reconnects with a 1, 2, 4 … 30 s backoff. Amounts are fixed at join time.
- [ ] **Step 4:** Run `bun test`. Commit `feat(pulse): stream Room Pulse from Coingecko`.

### Task B6: Waves, photos, socials, handshake

**Files:** Create `backend/src/social/*` and tests.

**Interfaces:** Produces `handshakeMemo(roomId: string, a: string, b: string, salt: string): string`;
`verifyMemoTx(rpc, signature: string, memo: string, signer: string): Promise<'ok' | 'not_found' | 'wrong_memo' | 'wrong_signer'>`;
routes of SPEC §7.1 for waves, photo and handshakes.

- [ ] **Step 1: Write the failing tests**

```ts
test('the memo does not depend on the order of the two keys', () => {
  const m = handshakeMemo('r1', 'B', 'A', 's')
  expect(m).toBe(handshakeMemo('r1', 'A', 'B', 's'))
  expect(m).toMatch(/^lt1:[0-9a-f]{64}$/)
})
test('a sixth pending wave gets 429 too_many_waves', async () => {})
test('a wave older than 10 minutes cannot be accepted: 410 wave_expired', async () => {})
test('auto-approve only when the target turned it on and the requester is verified', async () => {})
test('a wave to a ghost or a blocked member gets 404 not_found', async () => {})
test('socials are shared only after both people tap', async () => {})
test('a used signature gets 409 tx_used; a signature by the other person gets 400 wrong_signer', async () => {})
test('a photo over 2 MB gets 413; a photo is deleted when its owner leaves', async () => {})
```

- [ ] **Step 2:** Run `bun test src/social`. Expected: FAIL.
- [ ] **Step 3:** Implement. Salt: 16 random bytes, kept only in `handshakes`. `verifyMemoTx` reads the devnet
      transaction (`getTransaction`, `jsonParsed`) and checks the memo program, the memo text and that `signer` signed.
      Unique index on each stored signature. Photos: JPEG or PNG, stored under `/data/photos/<roomId>/<profileId>`.
      Haptics are the app's job; the backend sends `wave` and `wave_accepted`.
- [ ] **Step 4:** Run `bun test`. Commit `feat(social): add waves, photos and the handshake memo`.

### Task B7: Safety, snapshots, legal pages

**Files:** Create `backend/src/safety/*` and tests.

- [ ] **Step 1: Write the failing tests:** a block hides both people from each other in `visibleMember` and stops
      waves; `DELETE /me` removes the profile, sessions, photos, handshake rows and the reports the user made, then
      returns 204; closing a public room writes a snapshot whose JSON has no `address`, `profileId` or photo field;
      `GET /rooms/:id/public` of a closed public room returns the snapshot with `recordedAt`; `/legal/privacy` returns
      HTML that names the data kept: wallet address, one location fix checked and dropped at join, inside/outside
      heartbeats, optional photo deleted with the room.
- [ ] **Step 2:** Run `bun test src/safety`. Expected: FAIL.
- [ ] **Step 3:** Implement with SPEC §5.6 and §5.11.
- [ ] **Step 4:** Run `bun run ci`. Commit `feat(safety): add report, block, delete account and snapshots`.

---

## Part A: App (Dicky)

App tasks change screens. Each ends with a check on the emulator with Fake Wallet, and on the Seeker where the task
says so. `npm run ci` in `app/` must pass before each pull request.

### Task A1: Dev build and Fake Wallet

- [ ] **Step 1:** Run `cd app && npm install && npm run android` on an emulator with Fake Wallet installed (MWA
      release v2.2.1).
- [ ] **Step 2:** In the Tools tab, connect, sign a message, and sign and send a devnet memo. Expected: each action
      shows success. The listing requires this before feature code.
- [ ] **Step 3:** Add `app/.env.example` with `EXPO_PUBLIC_API_URL=http://10.0.2.2:8787` (the emulator's address for
      the host machine). Install `expo-location`, `expo-camera`, `expo-haptics`, `@solana-program/token`,
      `react-native-qrcode-svg`. Commit `build(app): add the libraries for rooms`.

### Task A2: API client and server-issued sign-in

**Interfaces:**

- Consumes: `contract.ts` from B1; `/auth/nonce`, `/auth/verify`, `/me` from B2.
- Produces: `apiFetch<T>(path: string, init?: { method?: string; body?: unknown; token?: string }): Promise<T>` that
  throws `ApiError { code: ApiErrorCode }`; `useSession(): { token: string | null; profile: Profile | null; signIn(): Promise<void>; signOut(): void }`;
  `serializeSignInOutput(output: SignInOutput): { address: string; signature: number[]; signedMessage: number[] }`.

- [ ] **Step 1:** Test `serializeSignInOutput` returns a 64-number `signature` and the address string. Run `npm test`:
      FAIL, then implement, then PASS.
- [ ] **Step 2:** Implement sign-in: `POST /auth/nonce { address }` → `signIn(signInInput)` with the wallet →
      `POST /auth/verify`. The payload comes from the server; do not use `createSignInSession` for login. Keep the
      token in MMKV, as `cluster/data-access/mmkv-cache.ts` does.
- [ ] **Step 3:** Add Seeker Connect: `@solana-mobile/seeker-connect-react-native` and
      `components/seeker-wallet-provider.tsx` from `expo-kit-minimal`. Set `identity.uri` in `app-providers.tsx` to
      `PUBLIC_BASE_URL` once the domain is known (SPEC §12).
- [ ] **Step 4:** Check on the emulator: sign-in shows the short address; on the Seeker the profile shows "verified".
      Commit `feat(auth): sign in with a server-issued SIWS payload`.

### Task A3: Create a room, QR, join

**Interfaces:** Produces `parseRoomUrl(url: string, base: string): string | null`; `joinErrorMessage(code: JoinError): string`;
screens `rooms-feature-create.tsx`, `rooms-feature-join.tsx`.

- [ ] **Step 1:** Tests: `parseRoomUrl('https://x.test/r/ab12', 'https://x.test') === 'ab12'`; a URL of another host
      gives `null`; `joinErrorMessage` returns a non-empty text for each of the 4 codes. Run, FAIL, implement, PASS.
- [ ] **Step 2:** Create screen: name, radius slider 50 to 500 m, public switch, center from one fix (the host can move
      it). Show the QR of the returned `url`.
- [ ] **Step 3:** Join screen: scan with `expo-camera`, then the preset picker (A4), then one fix with
      `Location.Accuracy.Highest`; send `mocked` from the fix. Map each error code with `joinErrorMessage`.
- [ ] **Step 4:** Check on two emulators: host creates, guest scans and joins; a mocked fix shows the mocked text.
      Commit `feat(rooms): create a room and join by QR`.

### Task A4: Presets and Customize

**Interfaces:** Consumes `PRIVACY_FIELDS` and `PRESET_TOGGLES` from `contract.ts` (B1). The backend tests them.

- [ ] **Step 1:** Preset picker (Ghost, Social, Open) with one line per preset from SPEC §5.3. Join (A3) waits for it.
- [ ] **Step 2:** Customize screen renders `PRIVACY_FIELDS` as switches, starts from `PRESET_TOGGLES[preset]`, and calls `PUT /me/privacy`. Commit
      `feat(privacy): add presets and per-metric switches`.

### Task A5: Room screen and socket

**Interfaces:** Produces `useRoomSocket(roomId: string): { room: RoomState; send(msg: WsClientMessage): void }`.

- [ ] **Step 1:** Implement the socket: `/ws?token=`, reconnect with 1, 2, 4 … 30 s backoff. On
      `removed{reason:"timeout"}` while the user still stands inside, rejoin with a new fix (Review Focus 2).
- [ ] **Step 2:** Room screen: member count with Ghost count, Shared Bag, Room vs Market, live Room Pulse, member list
      from the `room` message. `CoingeckoAttribution` sits next to every block of Coingecko data.
- [ ] **Step 3:** Check: restart the backend while two emulators are in a room. Expected: both are back in the room
      within 60 s without a tap. Commit `feat(rooms): add the live room screen`.

### Task A6: Presence

**Interfaces:** Produces `isInside(fix: LatLng, center: LatLng, radiusM: number, accuracyM: number): boolean`, the same rule
as the B3 join check: `distance <= radiusM + min(accuracyM, 100)`. A stricter rule would remove an indoor user right
after a valid join.

- [ ] **Step 1:** Test with the B3 numbers: 80 m from the center, radius 50, accuracy 40 → `true`; accuracy 20 →
      `false`; 200 m from the center, radius 50, accuracy 500 → `false`, because accuracy counts at most 100 m.
      FAIL, implement, PASS.
- [ ] **Step 2:** `use-presence.ts`: `watchPositionAsync` only while the app is in the foreground; `hb` every 30 s
      with `inside`; stop on background. No background location permission.
- [ ] **Step 3:** Check: move the emulator location outside the radius. Expected: the member leaves the room within
      30 s. Commit `feat(rooms): add presence and auto-exit`.

### Task A7: Wave

- [ ] **Step 1:** Member sheet with "Wave"; incoming wave with Approve and Decline; on `wave_accepted` call
      `Haptics.notificationAsync(Success)` and show the .skr name, meet point and photo (Open only).
- [ ] **Step 2:** Optional photo for Open users at join (`expo-camera`); "Share socials" for X and Telegram.
- [ ] **Step 3:** Check on emulator + Seeker: the Seeker waves, the emulator approves, both vibrate. Commit
      `feat(social): add waves and meeting details`.

### Task A8: Handshake

**Interfaces:** Produces `findMemoSignature(infos: { signature: string; memo: string | null }[], memo: string): string | null`.

- [ ] **Step 1:** Test: the RPC `memo` field has the form `[64] lt1:…`; the function finds the signature whose memo ends
      with the given memo, else `null`. FAIL, implement, PASS.
- [ ] **Step 2:** "Handshake": `POST /handshakes` → `executeWalletSignAndSendTransaction({ text: memo })` on devnet →
      `POST /handshakes/:id/confirm`. On `session-closed`, call `getSignaturesForAddress` (limit 10) and
      `findMemoSignature` before a retry.
- [ ] **Step 3:** Check: both people sign; the explorer shows the memo with the hash only. Commit
      `feat(social): add the handshake memo`.

### Task A9: Safety

- [ ] **Step 1:** Report (with a reason) and Block in the member sheet. "Delete account" in Settings with a confirm
      step → `DELETE /me` → sign out.
- [ ] **Step 2:** Check: after a block, neither person sees the other. Commit `feat(safety): add report, block and delete`.

### Task A10: Spectate and My card

- [ ] **Step 1:** Opening a room URL without joining shows Layer 1 from `GET /rooms/:id/public`. A past room shows
      "Recorded at <event>, <date>".
- [ ] **Step 2:** "My card" tab from `GET /me/card`: tiers with the numbers behind them, Narrative DNA, attribution.
      An empty card shows one line with a link to the past public rooms.
- [ ] **Step 3:** Check with Fake Wallet: the empty card and a past room both show data. Commit
      `feat(card): add My card and spectate`.

### Task A11 (cut first): radar, SKR tip, share

Live pin radar (SPEC §5.8, `react-native-svg`, pins from `dxM`/`dyM`), SKR tip (SPEC §5.10), share card. Build only
after A1–A10 work on the Seeker. The backend owner adds the pin relay in the same window: a `pos` message becomes
`pin { address, dxM, dyM }` (`offsetM` from B3) for verified members of the same room only, in memory only. Tests: an
unverified member gets no `pin`; a member who left gets none; `pos` never reaches the log.

---

## Part C: Release

### Task C1: Deploy (backend owner, after the domain decision)

- [ ] Build the Docker image, run it with a volume on `/data` and HTTPS from the host. Set `PUBLIC_BASE_URL`.
- [ ] Run `curl https://<domain>/health`. Expected: `{"ok":true}`. Point `EXPO_PUBLIC_API_URL` at the domain.

### Task C2: APK (Dicky)

- [ ] `cd app/android && ./gradlew assembleRelease` with the dApp Store key, arm64-v8a. Install on the Seeker and on
      an emulator with Fake Wallet; connect and sign must work on both.
- [ ] Publish GitHub Release `v0.1.0` on 2026-12-12 and the final release on 2026-12-15.

### Task C3: Meetup (both, 2026-12-13 or 14)

- [ ] 5 to 10 people with Android phones and their own mainnet wallets, who agree to the recording. The Seeker is the
      verified person in the wave and pin scenes.
- [ ] Record the SPEC §8 storyline. Make the room public, so its snapshot stays for the judges. Collect feedback.

### Task C4: Submission (backend owner, 2026-12-15)

- [ ] README: setup, `.env.example`, APK link, "How Coingecko API is used", "How Solana Mobile is used", 2 to 4
      screenshots or GIFs, meetup feedback.
- [ ] Video ≤ 3 min. Scan the git history for keys, then make the repo public.
- [ ] Fill the 8 form fields of the listing. Submit by 2026-12-15 22:00 WIB.
