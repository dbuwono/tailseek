# Tailseek: Design Spec

- Status: draft v0.2, 2026-12-08
- Product name: **Tailseek**. Android package `io.monklabs.tailseek`. URL scheme `tailseek`.
- Repo: https://github.com/Monk-Factory/tailseek, a monorepo for the app, the backend and this spec. It replaces `Monk-Factory/tailseek-mobile` and keeps its history. It is private now; it must be public before submission.
- Event: Long Tail hackathon (Coingecko API x Superteam), track "Seeker Mobile Apps with Coingecko Data"
- Deadline: 2026-12-15 23:59 UTC (2026-12-16 06:59 WIB). Results: 2026-12-22.
- Team: Dicky owns `app/`. The other team member owns `backend/`, the data engine, the README and the demo video.
- Language: this document uses ASD-STE100 Simplified Technical English.

## 1. Intent

At crypto events, people ask each other two questions: "What do you hold?" and "Why do you hold it?". This app makes that conversation easy and honest.

- A **room** is a place with a center point and a radius, for example a meetup venue.
- The room shows what the people inside it hold, as aggregate data.
- A person can choose to be visible, and can choose to be met.
- Every number comes from onchain data and the Coingecko API. No user can type or edit a number.

The track lens is "does it only make sense on a phone". This app needs the phone for location, presence, QR join, haptics and the Seed Vault signature.

### 1.1 Success criteria

1. A judge installs the APK on an emulator with Fake Wallet, connects and signs in less than 60 seconds.
2. A judge who is not at our location can still open a public room and see real data (section 5.6).
3. The demo video shows a real meetup with real wallets, from room creation to a handshake on the explorer.
4. The submission meets every rule in section 3 before the deadline.

## 2. Goals, non-goals and anti-goals

### 2.1 Goals (priority order; cut from the bottom)

| #   | Feature                                                                                      | Owner         | Cut?                                                 |
| --- | -------------------------------------------------------------------------------------------- | ------------- | ---------------------------------------------------- |
| 1   | Connect (Seeker Connect, fallback to MWA), SIWS sign-in, Genesis Token badge                 | app + backend | no                                                   |
| 2   | Create a room (center, radius 50 to 500 m) and join it (QR + one GPS check + mock rejection) | app + backend | no                                                   |
| 3   | Metrics engine (section 5.4)                                                                 | backend       | no                                                   |
| 4   | Layer 1: room aggregates, Room vs Market, Room Pulse (live)                                  | app + backend | no                                                   |
| 5   | Layer 2: presets Ghost / Social / Open, with per-metric toggles                              | app + backend | no                                                   |
| 6   | Presence and auto-exit                                                                       | app + backend | no                                                   |
| 7   | Wave: request, approve, haptics, meet point and photo                                        | app + backend | no                                                   |
| 8   | Handshake memo transaction (hash only)                                                       | app + backend | no                                                   |
| 9   | Report, block and delete account (dApp Store rule)                                           | app + backend | no                                                   |
| 10  | Spectate public rooms and past rooms (section 5.6)                                           | app + backend | no: success criterion 2 and anti-goal 4 depend on it |
| 11  | "My card": the user's own conviction card, outside any room                                  | app + backend | no                                                   |
| 12  | Live pin radar for preset Open                                                               | app + backend | yes                                                  |
| 13  | SKR tip                                                                                      | app           | yes                                                  |
| 14  | PvP and share: share card and a handshake leaderboard per room; Whale Badge                  | app + backend | yes                                                  |

### 2.2 Non-goals

- In-app chat.
- Swaps or trading.
- A meeting at a different place or a later time.
- Background location.
- iOS.
- Event import from Luma. NFC join.
- Monetization code. The business model is one line in the README and in the video (section 9).

### 2.3 Anti-goals (the build fails if one of these happens, even if all features work)

- A user can type or edit any number that the app shows as data.
- The exact location of a person reaches someone who is not a verified member of the same room, or reaches the disk, a log or the chain. (A room center is a venue point that the host chooses, not the location of a person. Section 5.2 says how the backend keeps it.)
- The Coingecko API key is in the APK or in the git history.
- A judge opens the app and sees only empty screens.
- The app is a wrapped web app.

## 3. Constraints

- **Template:** the app is scaffolded at the repo root with `npx solana-mobile@latest create` and the `expo-kit-wallet` template. Commit `f2fe48d` adds the untouched template: it has the same 84 files as `mobile/expo-kit-wallet` in `solana-mobile/templates`, plus `package-lock.json`. All features come after that commit. A later commit moves the app into `app/` (section 6.1).
- **Public repo:** the repo is private now. Make it public before the submission, and check the full git history for secrets first. On 2026-12-08 a scan of the history found no key.
- **Submission (from the listing):** one public GitHub repo link; the APK as a GitHub Release, linked from the README; a README with setup steps, an `.env.example` with no real keys, a "How Coingecko API is used" section, a "How Solana Mobile is used" section, and 2 to 4 screenshots or GIFs; a demo video of 3 minutes or less that shows the wallet flow. The listing rejects a template with a new skin and little else, and an integration that the README claims but the code does not have.
- **Built during the hackathon:** only work from 2026-12-01 counts. The first commit is from 2026-12-07. Connect and sign with Fake Wallet before any feature code.
- **Commits:** Conventional Commits, `type(scope): description`, for example `feat(rooms): add the join check`. `scripts/commit-lint.mjs` checks every commit of a branch in CI. Commits before the rule (up to `8bd12ff`) keep their messages, because a rewrite changes the template commit `f2fe48d`. Work goes through a branch and a pull request (decision 13). `CONTRIBUTING.md` lists the rules.
- **Monorepo:** confirmed by beeman (Solana Mobile) in the builders Telegram group: one repo is accepted "as long as the backend is there to support the mobile app".
- **Native Android:** Expo SDK 58, React Native 0.88, dev build. No PWA, no webview wrapper.
- **Wallet flow:** connect and sign must work with Fake Wallet on an emulator, and with Seed Vault on a Seeker.
- **Coingecko key:** only in `backend/` environment variables. Never in the app, never committed.
- **Attribution:** every screen that shows Coingecko data shows "Powered by Coingecko API", linked to `https://www.coingecko.com/en/api/`, next to the data.
- **Clusters:** transactions (memo, tip) go to devnet. Reads (holdings, Genesis Token, .skr) come from mainnet. Judges only have devnet SOL. Real holdings exist only on mainnet.
- **dApp Store readiness:** release-signed APK (not AAB), arm64-v8a, report + block + delete account, privacy policy and terms on public HTTPS pages. Precise location is "Regulated Data": collect the minimum, encrypt in transit, never sell.
- **Build host:** the team works on Windows. `eas build --local` does not run on Windows. Use EAS Cloud or `gradlew assembleRelease`.
- **Coingecko budget:** Analyst plan, 500,000 credits per month, 500 calls per minute.
- **One project, one track:** this app enters only the Seeker track.

## 4. Approaches (backend)

| Approach                                                                         | Trade-off                                                                                                                                                                         | Status                                                           |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| A. One Bun + Hono process, rooms in memory, SQLite on a volume, one Docker image | Fewest new concepts. Long-lived Coingecko WebSocket is easy. Coordinates stay in memory by design. One server is one point of failure; a restart drops presence, and apps rejoin. | **Chosen**                                                       |
| B. Cloudflare Workers + one Durable Object per room                              | Strong fit for "room = object with memory" and built-in alarms. New programming model; the outbound Coingecko WebSocket must survive object sleep.                                | Rejected: too much new material for one backend person in 7 days |
| C. Supabase (Postgres + Realtime + Edge Functions)                               | Fast CRUD. Edge Functions do not run continuously, so Room Pulse needs another process.                                                                                           | Rejected                                                         |

Upgrade path: move rooms to Durable Objects if one server becomes too small.

Host: a Docker host with HTTPS, for example Dokploy. The host is not decided yet. The backend must not depend on a host feature.

## 5. Design

### 5.1 Identity and sign-in

1. The app shows the Seeker Connect button when `walletAvailability()` is not `'none'`. Otherwise it uses MWA. `identity.uri` must be an `https` URL, because the Seeker wallet ends sessions for custom schemes.
2. The backend issues the whole SIWS payload (domain, address, nonce, issued-at time), not only a nonce, and stores it. The nonce is random, made on the server, used once, and expires after 5 minutes. This follows the Solana Mobile Genesis Token guide.
3. The wallet signs the payload. The backend checks the signature with `verifySignIn` against the stored payload, never against a copy from the request, and takes the public key from the address. Then it deletes the nonce.
4. The backend returns a bearer session token (24 hours).
5. The backend reads the Genesis Token with `getSeekerGenesisTokens` on mainnet. If it finds one, the profile gets the **verified** badge. The backend binds the Genesis Token mint to one profile, not to the wallet, because a Genesis Token can move between the user's own Seed Vault accounts.
6. The backend reads the primary .skr name with `getPrimarySkrDomain`. The app always shows the short address next to the name.
7. **One profile is one wallet.** All metrics come from that wallet. One Genesis Token mint verifies one profile at a time. If the token moves to another wallet of the same user, the profile of the new wallet gets the badge at its next sign-in, and the old profile loses it.

**Unverified users** (no Genesis Token, for example a judge on an emulator) can sign in, create rooms, join rooms and appear in aggregates. They cannot see pins or meet points of Open users, and their wave requests always need manual approval.

### 5.2 Rooms

**Create**

- Input: name, center (default: the host's current location; the host can move it), radius (50 to 500 m), public flag.
- A room closes 12 hours after creation. The host can close it earlier.
- Room IDs are random 128-bit values.
- The backend stores the center in SQLite only while the room is open, so a room survives a server restart. When the room closes, the backend deletes the center.
- After a restart, the backend loads open rooms from SQLite. Members are in memory only, so each app rejoins with a new location fix.

**Join**

1. The user scans the room QR code. The QR holds the room URL.
2. The user must pick a preset before the join completes (section 5.3). Until then, the user is not visible and not counted.
3. The app takes one location fix. The fix must be `fine` accuracy and `mocked === false`.
4. The app sends the coordinates once. The backend checks the distance to the center against the radius, then forgets the coordinates.
5. The backend rejects the join if the fix is mocked, coarse, or outside the radius. The error tells the user which check failed.

**Presence**

- While the app is in the foreground, it watches the position with `watchPositionAsync`. The app checks the radius on the device.
- Every 30 seconds, the app sends a heartbeat with `inside: true | false`, and no coordinates.
- The backend removes a member when a heartbeat says `inside: false`, or when no heartbeat arrives for 5 minutes.
- If the server restarts, the app rejoins with a new location fix.

### 5.3 Privacy: presets, toggles and hard locks

| Preset | Visible to verified members of the same room                                                                                                |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Ghost  | Nothing about this person. The person counts only in aggregates.                                                                            |
| Social | For each holding: token, % of portfolio, hold days, tier, other conviction metrics. The person can receive wave requests.                   |
| Open   | Social, plus .skr name, value range, photo, meet point text, and the live pin (section 5.8). Optional auto-approve for verified requesters. |

- The preset sets default toggles. The user can then switch each metric on or off in a "Customize" screen. The list of metrics is one array; the screen renders it as switches.
- **Hard locks (no toggle can open these):** exact balances, exact USD values, coordinates outside the same room, any data after the room closes.
- **Value range** comes from onchain data: `value_usd` from Coingecko, mapped to fixed buckets (`<$100`, `$100–1K`, `$1K–10K`, `$10K–100K`, `$100K+`). The user cannot type it.
- **Aggregate privacy:** a token appears in room aggregates only when at least 3 members hold it. Room-level value aggregates appear only when the room has at least 3 members. This stops an aggregate from revealing one person.

**Who sees what**

| Viewer                        | Ghost user      | Social user                | Open user                                                 |
| ----------------------------- | --------------- | -------------------------- | --------------------------------------------------------- |
| Spectator (not in the room)   | aggregates only | aggregates only            | aggregates only                                           |
| Unverified member             | aggregates only | Social fields              | Social fields                                             |
| Verified member               | aggregates only | Social fields              | Open fields + pin, but no value range while the pin is on |
| Approved contact (after wave) | n/a             | Social fields + meet point | all Open fields                                           |

### 5.4 Metrics engine (backend)

**Inputs per wallet**

- `GET /onchain/wallets/{address}/balances?networks=solana&sort=value_usd_desc`: top 10 holdings by value, and `total_value_usd`.
- `GET /onchain/wallets/{address}/pnl?networks=solana`: average buy price, buy and sell counts per token.
- `GET /onchain/networks/solana/wallets/{address}/trades` and `.../transfers`: 30-day windows, up to 12 months back, for the top 10 tokens. This scan runs in the background after the join.

**Inputs per token (cached for the whole server)**

- `GET /onchain/networks/solana/tokens/{address}/ohlcv/day`: cache 1 hour.
- `GET /onchain/networks/solana/tokens/{address}/info`: `categories`, cache 24 hours.
- `GET /onchain/networks/solana/tokens/{address}/top_holders?holders=max`: only for Whale Badge (goal 14), cache 1 hour.
- `GET /global`: Fear & Greed index for Room vs Market, cache 10 minutes.

**Metric definitions**

| Metric              | Definition                                                                                                                                                            | Display example                           |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `hold_days`         | Days since the earliest acquisition of the token (a buy trade or an incoming transfer) in the 12-month scan, while the current balance is more than 0. Capped at 365. | "hold 412 days" shows as "hold 365+ days" |
| `drawdown_survived` | The largest peak-to-trough drop of the daily close between the first acquisition and now.                                                                             | "held through -78%"                       |
| `portfolio_pct`     | `value_usd / total_value_usd`                                                                                                                                         | "34% of the bag"                          |
| `vs_entry`          | Current price / `average_buy_price_usd`. Null if the wallet has no buys of the token.                                                                                 | "+3.2x", or "free (airdrop)" when null    |
| `dip_buyer`         | True if a buy happened while the daily close was at least 30% below the highest close of the 30 days before.                                                          | badge "Dip Buyer"                         |
| `never_sold`        | `total_sell_count == 0` and `total_buy_count >= 1`                                                                                                                    | "12 buys, 0 sells"                        |
| `narrative_dna`     | Token `categories`, weighted by `value_usd`, top 3                                                                                                                    | "62% Meme · 25% AI · 13% DePIN"           |
| `whale_rank`        | Rank of the wallet in `top_holders` (max 40)                                                                                                                          | "holder #17" (goal 14)                    |

**Tiers (first match wins)**

1. Diamond: `hold_days >= 180` and `drawdown_survived >= 50%` and `never_sold`.
2. Paper: the wallet sold at least 50% of the amount it bought, and one sell happened within 7 days after a drop of 20% or more.
3. Rock: `hold_days >= 30`.
4. Tourist: `hold_days < 30`.

Dip Buyer is a badge on top of any tier. The app shows the numbers behind every tier.

**Freshness and budget**

- The backend computes wallet metrics on join and caches them for 15 minutes.
- Estimated cost: 15 to 40 calls per wallet. A room of 100 people costs about 4,000 calls, which is less than 1% of the monthly credits.
- The backend limits itself to 400 calls per minute, with a queue.

**Day-1 gate (before any metric UI work)**

- Run the wallet endpoints against 3 real Solana wallets that are older than 12 months.
- Record: the earliest trade date returned, whether PnL matches a manual check, the call count, and the time per wallet.
- If history is shorter than 12 months, the `hold_days` cap becomes the history depth, and the tier thresholds scale down. Record the change in this document.
- **If the gate fails for another reason** (PnL does not match the manual check, or the cost is more than 60 calls per wallet), use the **reduced metric set**: `portfolio_pct`, `vs_entry`, `never_sold`, `narrative_dna`. These need only balances, PnL and token info, about 2 calls per wallet plus cached token calls. Tiers then use: Diamond = `never_sold` and `total_buy_count >= 3`; Paper = sells are at least 50% of buys; Rock = everything else. Record the change in this document. Coingecko stays the only data source.

**My card (goal 11)**

- After sign-in, the user sees the conviction card of their own wallet, outside any room: tiers, metrics and Narrative DNA.
- A wallet with no mainnet holdings (for example Fake Wallet) sees an empty card with one line that points to the past public rooms (section 5.6).

### 5.5 Layer 1: room aggregates

| Item                                                                                | Source              |
| ----------------------------------------------------------------------------------- | ------------------- |
| Member count, and the count of Ghost members                                        | presence            |
| Shared Bag: top tokens by the number of holders (minimum 3), with average hold days | member metrics      |
| Room unrealized PnL %                                                               | sum of member PnL   |
| Room vs Market: room PnL next to the Fear & Greed value                             | `/global`           |
| Room Pulse: % change of the room bag since the room opened                          | Coingecko WebSocket |

**Room Pulse**

- The backend keeps one WebSocket to Coingecko.
- It subscribes to channel G1 (`OnchainSimpleTokenPrice`) for the union of the top tokens of all open rooms, with a maximum of 100 per socket.
- It computes each room's bag value with weights fixed at join time.
- It sends `pulse` messages to room clients every 5 seconds, not more often.

### 5.6 Spectate (goal 10)

- **Public room:** anyone can open it with the room URL. The viewer sees Layer 1 only. No GPS check.
- **Past room:** when a public room closes, the backend keeps an aggregate snapshot: token list, holder counts, average hold days, tier mix. It never keeps an individual. Room Pulse for a past room uses live prices on the snapshot bag ("the bag of the 13 Dec meetup, live now").
- The app labels a past room as "Recorded at <event>, <date>". This is not fabricated data: it is real aggregate data with a clear label. The Coingecko Builder Kit uses the same "recorded" pattern.
- This is how a judge who is not at our location sees real data.

### 5.7 Wave (meeting request)

1. A member sends a wave to a Social or Open member of the same room.
2. Auto-approve happens only when the target turned it on and the requester is verified. Otherwise the target approves or declines.
3. On approval, both phones vibrate (`expo-haptics`). Each person sees the other's .skr name, meet point text and photo (Open only).
4. A request expires after 10 minutes. A user can have at most 5 pending requests.
5. After they meet, each person can tap "Share socials" to exchange X and Telegram handles. Both must tap.
6. **Photo (optional):** an Open user can take one when they join a room. It belongs to that room only. The backend deletes it when the user leaves or the room closes. Without a photo, the meet point text is the only cue.

### 5.8 Live pin radar (goal 12, preset Open only)

- The user sees a consent screen first: "All verified people in this room can see your exact position."
- While the app is in the foreground, the app sends coordinates about every 10 seconds over the WebSocket.
- The backend relays them only to verified members of the same room. It keeps them in memory only. It never writes them to the database, a log or the chain.
- The app draws a **radar**: the room circle, with pins placed by their offset in meters from the center. It uses `react-native-svg` and no map tiles, so no map API key is needed.
- A "Hide me" button is always visible. The pin turns off when the user leaves the radius or the room closes.
- While the pin is on, the value range is hidden from members who are not approved contacts.

### 5.9 Handshake (goal 8)

1. After an approved wave, either person taps "Handshake".
2. The backend returns a memo string: `lt1:` followed by the hex of `sha256(roomId | sortedPubkeyA | sortedPubkeyB | salt)`. The salt is random per handshake and stays on the backend.
3. Each person signs and sends a devnet transaction with that memo (`getAddMemoInstruction`, program `MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`).
4. The app posts the transaction signature. The backend fetches the transaction and checks the memo and the signer.
5. The handshake is complete when both transactions are valid.
6. The memo holds only the hash. A reader of the chain cannot see who met whom or where. If a sign-and-send returns `session-closed`, the app checks the chain before it retries.

### 5.10 SKR tip (goal 13)

- From the handshake screen, a person can send SKR to the other person with `getTransferCheckedInstruction`.
- On mainnet, the mint is `SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3` (6 decimals, classic SPL Token program).
- On devnet, the app uses a test mint from the config and shows the label "devnet test token".

### 5.11 Safety and moderation (goal 9)

- **Report:** a member can report another member with a reason.
- **Block:** a block hides both people from each other, and stops waves between them.
- **Delete account:** deletes the profile, photos, handshake rows and reports made by the user. The onchain memos stay, but they hold only hashes.
- The backend serves the privacy policy and the terms as static HTTPS pages.

## 6. Architecture

### 6.1 Repository layout

```
Monk-Factory/tailseek            one GitHub repo, public at submission
├── app/                         Expo app from the expo-kit-wallet template (Dicky)
│   ├── src/app/                 Expo Router routes
│   ├── src/features/<feature>/  data-access/, ui/, util/
│   └── package.json             own lockfile, .gitignore, .prettierignore
├── backend/                     Bun + Hono service, Dockerfile, own package.json
├── docs/SPEC.md                 this document
├── scripts/commit-lint.mjs      commit check for the whole repo
├── .github/workflows/main.yml   job "commits" at the root, job "app" in app/
├── CONTRIBUTING.md              branch, commit, check and secret rules
└── README.md                    APK link, setup, "How Coingecko API is used",
                                 "How Solana Mobile is used", 2 to 4 screenshots
```

`app/` and `backend/` are independent folders. Each has its own `package.json`, lockfile, `tsconfig.json` and checks. There are no workspaces and no shared package. Thus Metro needs no monorepo config, and the app tooling never reads `backend/`. `.prettierrc` stays at the root, so both folders share one format style.

This layout follows Solana Mobile practice:

- The `seeker-domains` server guide in `solana-mobile/solana-mobile-skills` puts the server in a `backend/` folder.
- Solana Mobile confirmed in the builders Telegram that one repo with the app and its backend is one project.
- `npx solana-mobile@latest create` makes a standalone project folder. EAS Build and `gradlew assembleRelease` run from `app/`.

The CI workflow runs `npm run ci` in `app/`. The first backend pull request adds a `backend` job that runs `bun test` and the type check in `backend/`.

### 6.2 App

- Template: `expo-kit-wallet` (already has .skr, the Genesis Token badge, SIWS and memo). Copy `components/seeker-wallet-provider.tsx` from `expo-kit-minimal` for Seeker Connect.
- UI kit: HeroUI Native + Uniwind, as the repo already uses.
- Code layout: one folder per feature in `app/src/features/<feature>/` with `data-access/`, `ui/` and `util/`, as the template does. New features follow the same layout: for example `rooms`, `presence`, `wave`, `handshake`, `profile`.
- Wallet identity: `app/src/features/core/data-access/app-providers.tsx` sets `uri: 'tailseek://tailseek'`. Seeker Connect needs an `https` URI (section 5.1). Change it to the backend public domain when the domain is known (section 12, question 3).
- Libraries to add: `expo-location`, `expo-camera` (QR scan), `expo-haptics`, `@solana-program/token` (tip). `react-native-svg` is already in the template.
- Release: APK, release-signed with a key used only for the dApp Store, published as a GitHub Release.

### 6.3 Backend

- Bun + Hono. WebSocket through `Bun.serve`. SQLite through `bun:sqlite` on a mounted volume.
- In memory only: room members, presence timers, coordinates, the Coingecko WebSocket and the price state.
- Abuse controls from the Solana Mobile server guide (`seeker-domains/references/server.md`): a rate limit per IP and per session, a body limit on every route, a cache in front of every Coingecko and RPC call, and RPC and Coingecko keys only in server environment variables. `hono/cors` only sets headers and does not reject a request. Thus the rate limit and the session check are the controls that stop abuse, not CORS.
- SQLite tables: `profiles`, `sessions`, `nonces`, `rooms`, `room_snapshots`, `waves`, `handshakes`, `reports`, `blocks`, `wallet_metrics_cache`, `token_cache`.
- Environment variables: `COINGECKO_API_KEY`, `SOLANA_MAINNET_RPC_URL`, `SOLANA_DEVNET_RPC_URL`, `PUBLIC_BASE_URL`, `SESSION_SECRET`, `DEVNET_TIP_MINT`. Each one is listed in `backend/.env.example` with no real value.

## 7. API contract (source of truth for app and backend)

All REST calls use JSON and the header `Authorization: Bearer <token>`, except the auth calls and the public room calls. Errors return `{ "error": "<code>", "message": "<text>" }`.

### 7.1 REST

| Method | Path                             | Body                                                  | Returns                                                                                                        |
| ------ | -------------------------------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| POST   | `/auth/nonce`                    | `{ address }`                                         | `{ signInInput }`                                                                                              |
| POST   | `/auth/verify`                   | `{ signInInput, signInOutput }`                       | `{ token, profile }`                                                                                           |
| GET    | `/me`                            |                                                       | `{ profile, metricsStatus: "pending" \| "partial" \| "ready" }`                                                |
| GET    | `/me/card`                       |                                                       | `{ holdings: [{ token, metrics, tier, badges }], narrativeDna, metricsStatus }`                                |
| PUT    | `/me/privacy`                    | `{ preset, toggles, autoApprove }`                    | `{ profile }`                                                                                                  |
| DELETE | `/me`                            |                                                       | `204`                                                                                                          |
| POST   | `/rooms`                         | `{ name, lat, lng, radiusM, isPublic }`               | `{ roomId, url }`                                                                                              |
| GET    | `/rooms/:id/public`              |                                                       | `{ room, aggregates }` (public or past rooms only)                                                             |
| POST   | `/rooms/:id/join`                | `{ lat, lng, accuracyM, mocked, preset, meetPoint? }` | `{ room, aggregates, members }` or error `outside_radius`, `mocked_location`, `coarse_location`, `room_closed` |
| POST   | `/rooms/:id/photo`               | multipart image                                       | `{ photoUrl }`                                                                                                 |
| POST   | `/rooms/:id/leave`               |                                                       | `204`                                                                                                          |
| POST   | `/rooms/:id/close`               |                                                       | `204` (host only)                                                                                              |
| GET    | `/rooms/:id/members/:address`    |                                                       | visible fields for this viewer (section 5.3)                                                                   |
| POST   | `/rooms/:id/waves`               | `{ to }`                                              | `{ waveId, status }`                                                                                           |
| POST   | `/waves/:id/accept`              |                                                       | `{ contact }`                                                                                                  |
| POST   | `/waves/:id/decline`             |                                                       | `204`                                                                                                          |
| POST   | `/waves/:id/socials`             | `{ x?, telegram? }`                                   | `{ shared: boolean }`                                                                                          |
| POST   | `/handshakes`                    | `{ waveId }`                                          | `{ handshakeId, memo }`                                                                                        |
| POST   | `/handshakes/:id/confirm`        | `{ txSignature }`                                     | `{ status: "waiting" \| "complete" }`                                                                          |
| POST   | `/reports`                       | `{ address, roomId, reason }`                         | `204`                                                                                                          |
| POST   | `/blocks`                        | `{ address }`                                         | `204`                                                                                                          |
| GET    | `/legal/privacy`, `/legal/terms` |                                                       | HTML                                                                                                           |

### 7.2 WebSocket `/ws?token=<token>`

| Direction     | Message                                                                                                      |
| ------------- | ------------------------------------------------------------------------------------------------------------ |
| app → backend | `{ t: "hb", roomId, inside }` every 30 s                                                                     |
| app → backend | `{ t: "pos", roomId, lat, lng }` about every 10 s (Open users with the pin on only)                          |
| backend → app | `{ t: "room", aggregates, members }` on every change                                                         |
| backend → app | `{ t: "pulse", roomId, pct, ts }` at most every 5 s                                                          |
| backend → app | `{ t: "pin", address, dxM, dyM }` (verified members of the same room only; offset in meters from the center) |
| backend → app | `{ t: "wave", waveId, from }`, `{ t: "wave_accepted", waveId, contact }`                                     |
| backend → app | `{ t: "handshake", handshakeId, status }`                                                                    |
| backend → app | `{ t: "removed", roomId, reason: "outside" \| "timeout" \| "closed" }`                                       |

The backend sends pins as offsets from the room center, not as latitude and longitude.

## 8. Demo and submission

**3-minute video storyline**

1. Hook: a meetup, people ask "what do you hold?".
2. The host creates a room. People scan the QR and join.
3. Layer 1 fills in. Room Pulse moves live.
4. One person picks Open. Another person sends a wave. Both phones vibrate. They meet.
5. Handshake: both sign. The memo shows on the explorer, as a hash only.
6. Privacy presets, and "every number is onchain + Coingecko".
7. Close with the business line (section 9).

**Recording:** at a real meetup on 2026-12-13 or 2026-12-14, with team members and friends: 5 to 10 people with Android phones and their own mainnet wallets, who agree to the recording. The aggregates need at least 3 members (section 5.3). The one Seeker with a Genesis Token is the verified person in the wave and pin scenes. Their feedback goes in the README ("Early user feedback is a plus").

**For judges:** one public past room from that meetup stays available through the judging period (section 5.6).

**README:** setup steps, `.env.example` files, the APK link, "How Coingecko API is used", "How Solana Mobile is used", 2 to 4 screenshots or GIFs, the attribution line.

## 9. Business model (one line, not built)

Token projects and event organizers pay for **sponsored holder rooms**: proof that attendees are real holders (onchain + Genesis Token), with aggregate stats only. POAP announced its shutdown in August 2026, so verified attendance has no live provider.

## 10. Day-1 tasks (the detailed plan comes after approval)

- Dicky: the template scaffold is done (commit `f2fe48d`). Point the local clone to `Monk-Factory/tailseek`, then build a dev APK, connect and sign with Fake Wallet, add the libraries in section 6.2.
- Backend owner: run the day-1 data gate (section 5.4). Start `backend/` with `/auth/nonce`, `/auth/verify` and `/rooms`, and add the `backend` CI job (section 6.1) in the same pull request.
- Both: freeze section 7. Any later change to section 7 needs both people to agree.

## 11. Decisions made in design review (for the record)

| #   | Decision                                                                                                                 | Made by                                      |
| --- | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------- |
| 1   | Reaction target: "wow" through a physical phone moment, with a funny tone                                                | team                                         |
| 2   | The core works with one phone; results can be shared and used for PvP                                                    | team                                         |
| 3   | Product: IRL social rooms (Layer 1 aggregates, Layer 2 opt-in holders)                                                   | team (idea from Dicky)                       |
| 4   | Presets plus per-metric toggles; numbers from onchain data only                                                          | team                                         |
| 5   | Anyone creates a room with a center and a radius; fake GPS is blocked; setup before visibility; realtime auto-exit       | team                                         |
| 6   | Open users can show an exact live pin, by their own choice                                                               | team, after reviewing the wrench-attack data |
| 7   | Wave, not chat                                                                                                           | team                                         |
| 8   | Handshake memo + optional SKR tip                                                                                        | team                                         |
| 9   | Business line: sponsored holder rooms                                                                                    | team                                         |
| 10  | Backend approach A, Docker, host decided later                                                                           | team                                         |
| 11  | Monorepo                                                                                                                 | confirmed by Solana Mobile in Telegram       |
| 12  | Monorepo `Monk-Factory/tailseek`, made from the `tailseek-mobile` history; name Tailseek; package `io.monklabs.tailseek` | team                                         |
| 13  | This spec lives in `docs/SPEC.md`. Every change to it goes through a pull request, not a direct push to `main`           | team                                         |
| 14  | Monorepo layout: `app/` (Expo app) and `backend/`, independent folders with no workspaces                                | team                                         |

**Calls made by the spec writer (check these):**

- Genesis Token is a badge, not a gate, because judges on emulators have none.
- Radius 50 to 500 m; rooms close after 12 hours.
- Coordinates are sent once at join; heartbeats carry no coordinates.
- Aggregates need at least 3 holders per token and 3 members per room.
- The pin radar uses SVG offsets, not a map library.
- Photos belong to one room and are deleted with it.
- Past public rooms keep an aggregate snapshot, so judges can see real data.
- The handshake memo holds a hash only.
- Transactions on devnet, reads on mainnet.
- Tier "Tourist" covers 0 to 29 days, so the tiers have no gap.
- Spectate (goal 10) and My card (goal 11) cannot be cut: they are how a judge with one phone sees real data.
- PvP means the handshake leaderboard per room and the share card (goal 14).
- One profile is one wallet.
- A room center is a venue point; it stays in SQLite while the room is open.
- If the data gate fails, the reduced metric set replaces the full set.
- The Open photo is optional.

## 12. Open questions for the team

1. **Host and domain:** the domain, the Docker host and who pays. Until then, `PUBLIC_BASE_URL` is a placeholder. This blocks three items: Seeker Connect on the Seeker, because `identity.uri` must be `https` (section 5.1); the SIWS domain; and the room QR URLs. Fix it before Seeker Connect work starts, and before the first release APK.

Answered on 2026-12-08:

- **Product name and Android package name** (decision 12). The dApp Store does not allow a package name change later, so `io.monklabs.tailseek` is final.
- **Meetup:** team and friends, 5 to 10 people, on 2026-12-13 or 2026-12-14 (section 8).
- **Devices:** the team has 1 Seeker with a Genesis Token. No flow needs two verified people: the viewer of a pin or a meet point, and the requester of an auto-approved wave, are the verified side. Thus the Seeker plays that side in every test and in the demo, and any other wallet plays the other side.
- **Coingecko key:** the team has the Analyst key. It goes only in `backend/.env`, which git ignores. The day-1 data gate (section 5.4) can run now.
