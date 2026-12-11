const UPDATED = '2026-12-11'

const page = (title: string, body: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:40rem;margin:2rem auto;padding:0 1rem;color:#1d1d1f}h2{margin-top:2rem}</style>
</head>
<body>
<h1>${title}</h1>
<p>Last change: ${UPDATED}.</p>
${body}
</body>
</html>
`

/**
 * The privacy policy (spec 5.13). It names what the backend keeps, what it keeps in memory only, and what it sends to
 * other services. Change it together with the code: `db.ts`, `rooms/live.ts`, `metrics/engine.ts`, `metrics/holdings.ts`,
 * `auth/sessions.ts`, `auth/siws.ts`, `chain.ts`, `app.ts`, `push/fcm.ts`, `push/routes.ts`.
 */
export const PRIVACY_PAGE = page(
  'Tailseek privacy policy',
  `<p>Tailseek is a hackathon prototype. At a meetup, it shows what the people in a room hold, without balances.</p>

<h2>What we keep</h2>
<ul>
<li>Your wallet address and the time you first signed in. Your Seeker Genesis Token and your .skr name, if your wallet has them.</li>
<li>Your privacy settings: the preset, the switches, auto-approve and the tokens you hide.</li>
<li>A sign-in request with your address. It works for 5 minutes. We delete it 1 day after it ends, at the next sign-in request.</li>
<li>A sign-in session, as a hash. It works for 24 hours. We delete it 7 days after it ends, at the next sign-in.</li>
<li>Metrics of your wallet, made from public chain data and CoinGecko data: per token the share of your portfolio, the hold days, the tier and similar numbers, and the USD value and unrealized PnL of the tokens with a PnL. We keep them as a cache, make them again when they are older than 15 minutes, when your token list changes or when you refresh, and delete them 1 day later, at the next metrics build. Other members never see a USD amount.</li>
<li>The list of your top tokens (address and symbol, no amount) for the token picker, for 2 minutes. The times of your last wallet refresh and of the last rebuild for a new token, so they run once per minute and once per 10 minutes.</li>
<li>The rooms you create: name, radius, public or private, and times. We keep the center of a room until it closes, then we delete it. The rest of the room stays. The database does not overwrite a deleted value at once: an old copy stays in its files until that space is used again, and in any database backup until the backup is deleted.</li>
<li>For a public room: the room numbers that it showed (member counts, shared tokens, room PnL). They name nobody. We keep them after the room closes, so other people can look at a past room.</li>
<li>Waves and handshakes: who waved to whom in which room, the status and the time. For a handshake also the memo, a random salt and the transaction signatures.</li>
<li>The reports and blocks that you make, with the reason that you give, and the reports and blocks that other people make about your address.</li>
<li>The badges that you earn, and your quest progress: per room, which quests a handshake counted for, and with which member.</li>
<li>Direct messages with the people in your network: the text, the sender, the time, and how far each of you has read. They are not end-to-end encrypted: the server keeps the text as you wrote it. We keep a thread until one of the two people deletes the account, also when a block hides it.</li>
<li>If you allow notifications: the push token of each phone you signed in on, at most 5, with the time the app last sent it to us. We delete a token when you sign out on that phone, when Google says it no longer works, or when you sign in with another wallet on that phone.</li>
</ul>

<h2>What we do not keep</h2>
<ul>
<li>Your location. When you join a room, the app sends one location fix. We check that you are inside the room, and then we drop it. We never store it or write it to a log.</li>
<li>While you are in a room, the app tells us every 30 seconds whether you are inside or outside the room. We keep this in memory only.</li>
<li>Your meet point text, in memory only, while you are in the room.</li>
<li>The live pin (preset Open, only when you turn it on): we send your position as meters from the room center to the verified members of the room. We keep it in memory only.</li>
<li>Your private keys. Your wallet signs; the app and the server never see the keys.</li>
<li>For the rate limit, the IP address of each request, in memory only, for about 1 minute.</li>
<li>While you are in a room: the room, your preset, your switches and your wallet metrics, in memory only. For the room PnL rule, the USD parts of the room PnL values shown, by member, until the room closes (at most 12 hours).</li>
<li>Our logs hold the route pattern (with no ID), the status and the time of each request, and error messages. We do not write an address, a room ID, a request body or a location to them.</li>
<li>Your trades. We build the swap for your wallet and keep no record of it.</li>
</ul>

<h2>Who sees what</h2>
<p>Other members see only what your preset and your switches show, and in a direct message thread, how far you have read. A Ghost shows no card. But we read the wallet of a Ghost too, and a Ghost counts in the member count, the Ghost count and the room PnL, which show only for a group of 3 or more. When a wave is accepted, both people see the address, the .skr name and the meet point of the other. You can send a direct message only to a person you completed a handshake with, and only the two of you see it. The other person sees how far you have read the thread, and when you read it, also with the preset Ghost. A block stops it at once and hides the thread from both of you.</p>

<h2>Other services</h2>
<ul>
<li>CoinGecko: we send your wallet address and token addresses to get balances, trades and prices for your metrics.</li>
<li>Jupiter, when you buy or sell: we send it your wallet address, the token and the amount, to get a quote and build the swap.</li>
<li>Solana RPC providers: we read your Genesis Token, your .skr name, your handshake transactions and, for a trade, your SOL and token balances. The app also asks an RPC provider from your phone whether your handshake or swap has landed.</li>
<li>Google Firebase Cloud Messaging, if you allow notifications: when someone sends you a message, waves at you, accepts your wave or completes a handshake with you, we send Google your phone's push token, the sender's .skr name or short address and the sender's address. For a wave, an accepted wave or a handshake, also the room ID, and for a wave the room name. Never the message text.</li>
<li>The company that hosts this server.</li>
</ul>

<h2>On chain</h2>
<p>A handshake is a memo transaction on Solana. It is public and it stays. It holds a hash only, so it does not show the room or the place. But the transaction shows the two wallets that signed it and the time it was sent, so a reader of the chain can see that two wallets made a handshake at about that time.</p>

<h2>Delete account</h2>
<p>In the app, open Settings and tap Delete account. We delete your profile, sessions, waves, handshake rows, the reports and blocks that you made, your badges and quest progress, your direct message threads (for both people in each), your push tokens, the cached metrics and token list of your wallet and your sign-in requests. Your open rooms close and their centers go. We keep the reports and blocks that other people made about your address, so they still apply if you sign in again. We keep the name, radius and times of the rooms you created, and room numbers that name nobody. The blocks that you made go, so if you sign in again, the people you blocked can see you again. Memo transactions on chain stay.</p>

<h2>Contact</h2>
<p>Open an issue in the Tailseek repository on GitHub.</p>`,
)

/** The terms of use (spec 5.13). */
export const TERMS_PAGE = page(
  'Tailseek terms of use',
  `<ul>
<li>Tailseek is a hackathon prototype. We give it as it is, with no warranty. It can stop at any time.</li>
<li>The numbers come from public chain data and CoinGecko. They can be wrong or late. They are not financial advice.</li>
<li>You are responsible for your wallet and for each transaction that you sign. A handshake is a Solana transaction: your wallet pays its small network fee.</li>
<li>Buying and selling goes through Jupiter, a separate service, and your wallet signs and sends each swap. Tailseek never holds your funds and takes no fee. You pay Solana's network fees, the pools on the route take their fees in the price, and a swap can fill up to 1% under its quote. A swap that lands cannot be undone.</li>
<li>Do not use Tailseek to harass, follow or deceive people, and do not fake your location. We can remove rooms and accounts that break these rules.</li>
<li>Meet people in public places, and take care.</li>
<li>We can change these terms. The date at the top shows the last change.</li>
</ul>`,
)
