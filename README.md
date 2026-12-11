# Tailseek

A React Native (Expo) app for the Solana Mobile Seeker, with its backend. Android only.

| Folder         | What it holds                                                                       |
| -------------- | ----------------------------------------------------------------------------------- |
| `app/`         | The Expo app                                                                        |
| `backend/`     | The Bun + Hono service that calls the CoinGecko API, so no key ships in the APK     |
| `packages/sdk` | `@tailseek/sdk`: code that the app and the backend share, such as the room geo rule |

The folders are npm workspaces: install once from the repository root.

Started from the official Solana Mobile [`expo-kit-wallet`](https://templates.solanamobile.com) template
(`npx solana-mobile@latest create`). It uses [@solana/kit](https://www.solanakit.com/) and
[@wallet-ui/react-native-kit](https://wallet-ui.dev/) to connect to a mobile wallet through Mobile Wallet Adapter,
with [HeroUI Native](https://heroui.com/docs/native) and [Uniwind](https://uniwind.dev/) for the interface.

## Download

Get the latest APK from [Releases](https://github.com/Monk-Factory/tailseek/releases/latest/download/tailseek.apk)
(Android 8+, arm64 and armv7). Builds before v0.1.0 were signed with a debug key: uninstall those first.

## What works today

- Connect and disconnect a mobile wallet.
- Read the connected account's balance and recent activity for the selected cluster.
- Show the wallet's primary `.skr` domain and a "Seeker verified" badge when it holds a Seeker Genesis Token.
- Sign a message, a memo transaction and a Solana Sign-In payload.
- Sign and submit a memo transaction, after checking the account can pay the fee.

## Requirements

- Node 22+
- Android Studio with the SDK, `ANDROID_HOME` set, and `platform-tools` on `PATH`
- A Seeker, or an Android emulator with a Mobile Wallet Adapter wallet installed

Check the Android setup with `npx -y solana-mobile@latest doctor`.

## Run

```bash
npm install        # from the repository root, for every folder
cd app
npm run android    # builds the development client and installs it
npm run dev        # afterwards: Metro only
```

The backend needs [Bun](https://bun.sh), a CoinGecko API key (Analyst plan or above) and a PostgreSQL 14 or later
database. It applies the schema at start:

```bash
cp backend/.env.example backend/.env   # then set COINGECKO_API_KEY and DATABASE_URL
cd backend
bun run dev        # http://localhost:8787, the emulator reaches it at http://10.0.2.2:8787
```

To run the backend in Docker: `docker build -f backend/Dockerfile -t tailseek-backend .` from the repository root.

The app depends on native modules, so it runs in a development build and not in Expo Go.

## Check

```bash
npm run check      # from the repository root: the checks of every folder
```

Each folder also runs its own: `npm run ci` in `app/` (typecheck, lint, format, unit tests, dependency audit,
Android bundle), `bun run ci` in `backend/` (typecheck, format, tests; the tests need a Postgres server, see
`TEST_DATABASE_URL` in `backend/.env.example`) and
`npm run ci --workspace @tailseek/sdk` (typecheck, format, tests).

GitHub Actions runs the same commands on every push to a branch other than `main`.

## Layout

Expo Router routes live in `app/src/app`, feature code in `app/src/features/<feature>`:

```
app/src/features/<feature>/
  data-access/   hooks, stores, RPC calls
  ui/            presentational components
  util/          pure helpers
  <feature>-feature-*.tsx   screens composed from the above
```

## Network notes

- Devnet and Testnet have default RPC URLs. Localhost and Mainnet are disabled until you add an RPC URL in
  Settings > Cluster.
- The `.skr` domain and Seeker Genesis Token lookups always read from mainnet through the public
  `https://api.mainnet-beta.solana.com` RPC, whichever cluster is selected.

## Release an APK

From a clean `main`, with `app/google-services.json` in place and the upload key named by the `TAILSEEK_UPLOAD_*`
properties in `~/.gradle/gradle.properties`:

```bash
scripts/release-apk.sh v0.1.0   # the tag must match "version" in app/app.json
```

It builds the signed APK (arm64 and armv7), refuses a debug-signed one, and attaches it to a new GitHub release as
`tailseek.apk`. Keep it a full release: `releases/latest` skips pre-releases, so the Download link would break.
