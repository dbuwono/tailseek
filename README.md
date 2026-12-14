<div align="center">

<img src="app/assets/images/icon.png" alt="Tailseek icon" width="96" height="96" />

# Tailseek

**See what the people in the room hold, and how long they have held it.**

A Solana Seeker app for crypto meetups, built for the CoinGecko × Superteam hackathon (Seeker Mobile Apps track).

[![Solana Mobile: Seeker](https://img.shields.io/badge/Solana_Mobile-Seeker-9945FF?logo=solana&logoColor=white)](https://solanamobile.com)
[![Expo SDK 58](https://img.shields.io/badge/Expo-SDK_58-000020?logo=expo&logoColor=white)](https://expo.dev)
[![CoinGecko API](https://img.shields.io/badge/CoinGecko-API-8DC63F)](https://www.coingecko.com/en/api)
[![License: Apache 2.0](https://img.shields.io/badge/license-Apache_2.0-blue)](LICENSE)

**[Download the APK](https://github.com/dbuwono/tailseek/releases/latest/download/tailseek.apk)** · Android 7.0+,
arm64 and armv7

**Demo video:** _link to be added_

</div>

<table>
  <tr>
    <td align="center"><img src=".github/screenshots/discover.png" alt="Discover map of London with six live rooms and their token pins" width="200" /><br /><sub>Rooms on the map</sub></td>
    <td align="center"><img src=".github/screenshots/room.png" alt="Room radar at Solana Builders Breakfast, people ringed by the tokens they share" width="200" /><br /><sub>Who is in the room</sub></td>
    <td align="center"><img src=".github/screenshots/card.png" alt="Member card with three tokens in common: PENGU, FARTCOIN and USELESS" width="200" /><br /><sub>A member's card</sub></td>
    <td align="center"><img src=".github/screenshots/token.png" alt="TRUMP token page with its chart and who holds it in Tailseek rooms" width="200" /><br /><sub>Token page, buy and sell</sub></td>
  </tr>
</table>

<sub>Screenshots use the built-in demo rooms and demo people.</sub>

## What it does

At a crypto meetup, everyone asks "what do you hold?" and "why?". The answers are hard to check, and the people who
share your bags are hard to find. Tailseek turns a venue into a room where every number comes from the chain and from
CoinGecko. Nobody can type one in.

- **Rooms tied to a place.** A host drops a room on the map with a 50 to 500 m radius. You join with a GPS fix, by
  scanning the room's QR code, or from a room link that opens the app. The server turns away a mocked or coarse
  location.
- **Conviction cards.** Each card shows a token's share of the wallet, days held, the drawdown sat through, price
  against entry, dip buys, never-sold, and a tier: Diamond, Rock, Paper or Tourist. Narrative DNA splits the wallet
  into Meme, AI, DeFi and other narratives.
- **A radar of the room.** People are grouped by the tokens they share with you, with token badges on their faces and
  a token filter. Angles are never real directions. The Shared Bag lists what the room holds in common, and Room Pulse
  moves with live CoinGecko prices.
- **You choose what to show.** Ghost, Social and Open presets, plus a switch per field. Ghost counts you in totals
  only.
- **Wave, meet, shake.** Wave at someone. When they accept, you both see the other's name and meet point, then
  sign a handshake memo onchain. A handshake adds them to your network, with a feed of their moves and direct
  messages.
- **Push notifications.** New messages, waves, accepted waves and handshakes. A tap opens the chat or the sender's
  card.
- **Token pages with buy and sell.** Price chart, market data and the rooms that hold the token, all from CoinGecko
  and the rooms themselves. Buy or sell for SOL without leaving the app: the connected wallet signs the swap in place.
- **Beyond one room.** The map pins each public room with its top token. Search any city and the map flies there, so
  you can see its rooms before you travel. The weekly IRL Index ranks the tokens held at public events against last
  week. Watch a public room from anywhere, and get a recap with room PnL, top tokens and
  who you met when it closes. Rooms carry quests, a handshake leaderboard and badges.

## How CoinGecko API is used

CoinGecko data drives the cards, the room numbers, the IRL Index and the token pages. Only the backend calls the
CoinGecko Pro API ([`backend/src/metrics/coingecko.ts`](backend/src/metrics/coingecko.ts)), and the app credits
CoinGecko wherever its data appears.

| Endpoint                                                             | What Tailseek does with it                                              |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `GET /onchain/wallets/{wallet}/balances`                             | The token picker and each token's share of the wallet                   |
| `GET /onchain/wallets/{wallet}/pnl`                                  | Buy and sell counts, average buy price: price against entry, tier       |
| `GET /onchain/networks/solana/wallets/{wallet}/trades`               | Twelve 30-day windows of swaps: days held, dip buys, panic sells        |
| `GET /onchain/networks/solana/wallets/{wallet}/transfers`            | Tokens that came in or left by transfer, for days held                  |
| `GET /onchain/networks/solana/tokens/{token}/ohlcv/{timeframe}`      | 365 daily closes for drawdown and dip buys; token page charts           |
| `GET /coins/{id}/market_chart`                                       | The same closes and charts for listed coins, across all markets         |
| `GET /onchain/networks/solana/tokens/{token}` (with `top_pools`)     | Token page: price, market cap, FDV, volume, liquidity, top pool         |
| `GET /coins/{id}`                                                    | Token page for listed coins: 7 d and 30 d change, supply, all-time high |
| `GET /onchain/networks/solana/tokens/{token}/info`                   | Holder count and categories, mapped to the Narrative DNA labels         |
| `GET /onchain/simple/networks/solana/token_price/{tokens}`           | Price and 24 h change on cards, pins, the Index and recaps              |
| `GET /onchain/networks/solana/tokens/multi/{tokens}`                 | Token symbol and logo                                                   |
| `GET /onchain/networks/solana/trending_pools`                        | Trending tokens get market data before any room holds them              |
| `GET /global`                                                        | The Fear & Greed index shown in each room                               |
| WebSocket `wss://stream.coingecko.com/v1`, `OnchainSimpleTokenPrice` | Live prices for Room Pulse, with a 30-second poll as the fallback       |

- **Caching.** Responses go into a Postgres cache with one load in flight per key, so many people asking for one token
  cost one call. Daily closes keep for 1 hour, categories for 24 hours, quotes and market data for 5 minutes. A built
  card keeps for 15 minutes. A failed call is never cached.
- **Rate limits.** The client caps itself at 400 calls a minute. Background wallet scans queue at up to 350 a minute,
  and the rest is kept for screens a person is waiting on.
- **The key stays on the server.** It lives only in `backend/.env`, goes out in the `x-cg-pro-api-key` header, and is
  never logged. The APK knows only the backend URL.

## How Solana Mobile is used

- **Seeker Connect, then Mobile Wallet Adapter.** On start, the app asks
  `@solana-mobile/seeker-connect-react-native` whether the device's certified Seeker wallet is there. If it is, the app
  connects and signs through Seeker Connect. Otherwise, or when the check takes over 3 seconds, it uses Mobile Wallet
  Adapter through `@wallet-ui/react-native-kit`.
- **Sign-In With Solana.** The backend builds the SIWS payload with a one-use nonce that ends after 5 minutes. The
  wallet signs it, and the backend checks the signature against the payload it stored, never against what the request
  sends.
- **A handshake onchain.** After a wave is accepted, each person signs and sends a Memo program transaction. The memo
  is `lt1:` plus a salted SHA-256 of the room and the two wallets, so the chain shows no room, place or time. The
  backend reads the transaction and checks the memo, the signer and the result before it counts.
- **Buy and sell in place.** The backend asks Jupiter for an unsigned swap for the signed-in wallet and checks that
  the wallet is its only signer and fee payer. Swaps over 5 % price impact are refused. The connected wallet signs and
  sends it, and the app waits for the confirmation onchain. The server signs nothing and takes no fee.
- **`.skr` names.** The backend reads the wallet's `.skr` name (`@solana-mobile/skr-domain`). Cards, waves and push
  notifications show it in place of the address.
- **Seeker Genesis Token.** The backend checks the wallet for a Genesis Token (`@solana-mobile/skr-genesis-token`). A
  holder gets a "Seeker verified" badge, and only verified people can be auto-approved when they wave.
- **Room links.** A room's QR code is an `https` link. With the app installed it opens the room through verified
  Android App Links; without it, the page offers the APK.
- **Phone-only by design.** Joining needs a real GPS fix. QR join uses the camera. Waves, handshakes and trades use
  haptics. Messages and waves arrive as push notifications.

The released APK runs on mainnet. A development build uses devnet unless `EXPO_PUBLIC_SOLANA_CLUSTER=mainnet` is set;
buy and sell need mainnet.

## Architecture

```mermaid
flowchart LR
  app["Android app<br/>Expo + React Native"]
  wallet["Seeker wallet<br/>Seeker Connect / MWA"]
  backend["Backend<br/>Bun + Hono"]
  cg["CoinGecko Pro API<br/>REST + price stream"]
  jup["Jupiter<br/>swap quotes"]
  rpc["Solana RPC<br/>memos, .skr, Genesis Token"]
  pg[("PostgreSQL")]
  fcm["Firebase Cloud Messaging"]

  app <--> wallet
  app -- "HTTPS + WebSocket" --> backend
  wallet -- "memo and swap transactions" --> rpc
  backend --> cg
  backend --> jup
  backend --> rpc
  backend <--> pg
  backend --> fcm
  fcm -.-> app
```

| Folder         | What it holds                                                                   |
| -------------- | ------------------------------------------------------------------------------- |
| `app/`         | The Expo app. Routes in `app/src/app`, feature code in `app/src/features`       |
| `backend/`     | The Bun + Hono service that calls the CoinGecko API, so no key ships in the APK |
| `packages/sdk` | `@tailseek/sdk`: the API contract and rules the app and the backend share       |

The app started from the official Solana Mobile [`expo-kit-wallet`](https://templates.solanamobile.com) template
(`npx solana-mobile@latest create`). It uses [@solana/kit](https://www.solanakit.com/),
[HeroUI Native](https://heroui.com/docs/native) and [Uniwind](https://uniwind.dev/).

## Run it yourself

**Requirements**

- Node 22+ and [Bun](https://bun.sh)
- PostgreSQL 14 or later
- A CoinGecko API key, Analyst plan or above (the wallet endpoints need it)
- Android Studio with the SDK, `ANDROID_HOME` set, and `platform-tools` on `PATH`
- A Firebase project's `google-services.json` at `app/google-services.json` (the Android build needs it, for push)
- A Seeker, or an Android emulator with a Mobile Wallet Adapter wallet such as
  [Fake Wallet](https://github.com/solana-mobile/mobile-wallet-adapter/releases)

**Backend**

```bash
npm install                            # from the repository root, for every folder
cp backend/.env.example backend/.env   # then set COINGECKO_API_KEY and DATABASE_URL
cd backend
bun run dev                            # http://localhost:8787; the schema is applied at start
```

**App**

```bash
cp app/.env.example app/.env   # EXPO_PUBLIC_API_URL: http://10.0.2.2:8787 is your machine, seen from the emulator
cd app
npm run android                # builds the development client and installs it
npm run dev                    # afterwards: Metro only
```

[`backend/.env.example`](backend/.env.example) and [`app/.env.example`](app/.env.example) list every variable, with no
real keys. The app uses native modules, so it runs in a development build, not in Expo Go.

**Testing alone.** Start the backend with `DEMO_CREW=1` and the host of a room can add a three-person demo crew, which
waves, accepts waves and completes handshakes. `DEMO_SEED=<lat>,<lng>` also seeds four demo rooms around a point. Both
are off by default.

**Checks.** `npm run check` from the repository root runs every folder's typecheck, lint, format check and tests. The
backend tests need a Postgres server: see `TEST_DATABASE_URL` in `backend/.env.example`.

**Release.** `scripts/release-apk.sh v0.1.0` builds the signed mainnet APK and attaches it to a GitHub release as
`tailseek.apk`.

## License

[Apache 2.0](LICENSE)
