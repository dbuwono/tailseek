# Tailseek

A React Native (Expo) app for the Solana Mobile Seeker, with its backend. Android only.

| Folder         | What it holds                                                                       |
| -------------- | ----------------------------------------------------------------------------------- |
| `app/`         | The Expo app                                                                        |
| `backend/`     | The Bun + Hono service that calls the Coingecko API, so no key ships in the APK     |
| `packages/sdk` | `@tailseek/sdk`: code that the app and the backend share, such as the room geo rule |

The folders are npm workspaces: install once from the repository root.

Started from the official Solana Mobile [`expo-kit-wallet`](https://templates.solanamobile.com) template
(`npx solana-mobile@latest create`). It uses [@solana/kit](https://www.solanakit.com/) and
[@wallet-ui/react-native-kit](https://wallet-ui.dev/) to connect to a mobile wallet through Mobile Wallet Adapter,
with [HeroUI Native](https://heroui.com/docs/native) and [Uniwind](https://uniwind.dev/) for the interface.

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

The app depends on native modules, so it runs in a development build and not in Expo Go.

## Check

```bash
npm run ci --workspace @tailseek/sdk   # SDK: typecheck, format, unit tests
cd app
npm run ci         # typecheck, lint, format, unit tests, dependency audit, Android bundle
```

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
