export type Preset = 'ghost' | 'social' | 'open'
export type Tier = 'diamond' | 'paper' | 'rock' | 'tourist'
export type MetricsStatus = 'pending' | 'partial' | 'ready'

/** The switches of the Customize screen, in screen order. The waitlist adds `valueRange` and `photo` when they ship. */
export const PRIVACY_FIELDS = [
  'token',
  'portfolioPct',
  'holdDays',
  'tier',
  'drawdown',
  'vsEntry',
  'dipBuyer',
  'neverSold',
  'narrativeDna',
  'skrName',
  'meetPoint',
  'pin',
] as const

export type PrivacyField = (typeof PRIVACY_FIELDS)[number]
export type Toggles = Record<PrivacyField, boolean>

const OPEN_ONLY: readonly PrivacyField[] = ['skrName', 'meetPoint', 'pin']

function toggles(isOn: (field: PrivacyField) => boolean): Toggles {
  return Object.fromEntries(PRIVACY_FIELDS.map((field) => [field, isOn(field)])) as Toggles
}

/** Default switches per preset. Social shows holdings and metrics; Open adds the fields that help find the person. */
export const PRESET_TOGGLES: Record<Preset, Toggles> = {
  ghost: toggles(() => false),
  social: toggles((field) => !OPEN_ONLY.includes(field)),
  open: toggles(() => true),
}

export type Profile = {
  address: string
  skrName: string | null
  verified: boolean
  preset: Preset
  toggles: Toggles
  autoApprove: boolean
  hiddenTokens: string[]
}

/** The SIWS payload from `POST /auth/nonce`. The app passes it unchanged to the wallet `signIn` call. */
export type SignInInput = {
  domain: string
  address: string
  statement: string
  uri: string
  version: '1'
  nonce: string
  issuedAt: string
  expirationTime: string
}

/**
 * The wallet `signIn` result as JSON: the bytes as arrays of numbers. No address: the backend uses the address of the
 * stored payload, so a wallet that signs with another account fails the check.
 */
export type SignInOutputBody = { signature: number[]; signedMessage: number[] }

/** `signInInput` is the object from `POST /auth/nonce`, sent back unchanged. The backend reads only its nonce. */
export type VerifyRequest = { signInInput: SignInInput; signInOutput: SignInOutputBody }
export type VerifyResponse = { token: string; profile: Profile }
/**
 * `GET /me`. `DELETE /me` answers 204 and deletes the account: profile, sessions, waves, handshake rows, the reports
 * and blocks the user made, badges, quest progress, the cached wallet metrics and token list, push tokens, and
 * sign-in requests. The user leaves its room, its open rooms close, and its sockets close with
 * `WS_CLOSE.sessionExpired`, which can come before the 204:
 * sign out in the app, and do not start a new sign-in for it. A second `DELETE /me` with the same token, also after
 * a lost 204, gets 401 `unauthorized`: the account is gone. A request that waits for its body while the account is
 * deleted also gets 401. Reports and blocks that other people made about the address stay, so a new sign-in with the
 * same wallet gets a new, empty profile that stays blocked. The policy pages are HTML at `LEGAL_PATHS`.
 */
export type MeResponse = { profile: Profile; metricsStatus: MetricsStatus }
/** The privacy policy and the terms of use: HTML pages on the backend, with no session. */
export const LEGAL_PATHS = { privacy: '/legal/privacy', terms: '/legal/terms' } as const

/** One row of the token picker. No amount and no USD value; `holdDays` is null until the trade scan ends. */
export type PickerHolding = { token: string; symbol: string; holdDays: number | null; isStable: boolean }
/**
 * `GET /me/holdings`: the list is cached 2 minutes. `POST /me/holdings/refresh` reads the wallet again and answers 202
 * at once; `/me/card` is `pending` until the new card is built, and keeps the old one meanwhile. Once per minute per
 * profile, else 429 `rate_limited` with `retryAfter` in seconds. A token shows only once CoinGecko indexes it.
 * `quotes` holds the logo of each row.
 */
export type HoldingsResponse = { holdings: PickerHolding[]; quotes: TokenQuote[] }

export type TokenMetrics = {
  token: string
  symbol: string
  portfolioPct: number
  holdDays: number | null
  drawdown: number | null
  vsEntry: number | null
  dipBuyer: boolean
  neverSold: boolean
  tier: Tier
}

export type NarrativeSlice = { category: string; pct: number }
/**
 * The badges (spec 5.11). From the wallet: `diamond-hands` (a Diamond token), `dip-buyer`. From handshakes, for life:
 * `first-handshake`, `met-diamond-hand` (also the badge of the quest "Meet a Diamond hand"), `shake-25`. From the
 * other room quests: `top-token-trio`, `different-dna`, `five-hands`. A badge is earned once and stays.
 */
export const BADGE_IDS = [
  'diamond-hands',
  'dip-buyer',
  'first-handshake',
  'met-diamond-hand',
  'shake-25',
  'top-token-trio',
  'different-dna',
  'five-hands',
] as const
export type BadgeId = (typeof BADGE_IDS)[number]
export type Badge = { id: BadgeId; earnedAt: string }

/** `GET /me/card`. `quotes` holds the market quote of each holding, one per token. */
export type Card = {
  holdings: TokenMetrics[]
  narrativeDna: NarrativeSlice[]
  badges: Badge[]
  metricsStatus: MetricsStatus
  quotes: TokenQuote[]
}

/** `description` is the host's short note about the event (see `CreateRoomRequest`), or null when there is none. */
export type Room = {
  id: string
  name: string
  description: string | null
  lat: number
  lng: number
  radiusM: number
  isPublic: boolean
  closesAt: string
}

/** A room's #1 token: its mint, the symbol the cards show, and the CoinGecko logo or null. */
export type RoomTopToken = { mint: string; symbol: string; imageUrl: string | null }

/**
 * `demo` is set only on a seeded or demo crew room, listed while the server has `DEMO_CREW=1`. `topToken` is the first
 * token of the Shared Bag the room shows (see `Aggregates`), so null below 3 card holders.
 */
export type PublicRoom = {
  id: string
  name: string
  description: string | null
  lat: number
  lng: number
  radiusM: number
  memberCount: number
  topToken: RoomTopToken | null
  demo?: true
}

/** Counts only the holders whose card shows the tier. */
export type TierCounts = Partial<Record<Tier, number>>
/** `tiers` and `dipBuyers` count only holders whose card shows the field; absent when none does or from an older snapshot. */
export type SharedToken = {
  token: string
  symbol: string
  holders: number
  avgHoldDays: number | null
  tiers?: TierCounts
  dipBuyers?: number
}

/**
 * The room numbers. `sharedBag` counts only what the member cards show; after new metrics it can count the old
 * holdings until the next 30-second tick. `roomPnlPct` is null below 3 members with a PnL value, and it takes a new
 * value only when it differs in at least 3 members from every value shown in the room, so it can be an older value.
 * Both are empty in a room of fewer than 3 members, and while a recount waits (up to 100 ms after a leave, a re-join
 * or a privacy change). `pulsePct` is the Room Pulse: the % change of the Shared Bag since the room got it, with each
 * holder of a token counted as the same USD amount, with 2 decimals. It is the value of the last `pulse` message, and
 * null below 3 members, while a recount waits, or when the room has no pulse (an empty Shared Bag or no priced token
 * yet). A server restart starts every pulse again at 0.
 */
export type Aggregates = {
  memberCount: number
  ghostCount: number
  sharedBag: SharedToken[]
  roomPnlPct: number | null
  fearGreed: number | null
  pulsePct: number | null
}

export type ValueBucket = '<$100' | '$100–1K' | '$1K–10K' | '$10K–100K' | '$100K+'

/**
 * One member as one viewer sees it. A field is absent when the member's switch or the viewer's rights hide it. `demo`
 * marks a person of a demo crew, on every person shape.
 */
export type VisibleMember = {
  address: string
  preset: 'social' | 'open'
  verified: boolean
  demo: boolean
  skrName?: string | null
  meetPoint?: string
  pinOn?: boolean
  holdings: Partial<TokenMetrics>[]
  narrativeDna?: NarrativeSlice[]
  valueRange?: ValueBucket
}

/** `GET /rooms/:id/members/:address`: the member and the market quote of each shown holding, for the logos. */
export type MemberView = VisibleMember & { quotes: TokenQuote[] }

/**
 * `GET /rooms/:id/quotes`: the quote of each Shared Bag token, then of each token the members you see show on their
 * cards, most held first, at most 50; for the logos of the room. Errors: 403 `forbidden` when the caller is not in the
 * room.
 */
export type RoomQuotesResponse = { quotes: TokenQuote[] }

export type Contact = { address: string; skrName: string | null; meetPoint: string | null; demo: boolean }
/**
 * One complete handshake with a person of the network. `signature` is the caller's own memo signature, or null (also
 * for a seeded demo handshake, which has none).
 */
export type NetworkHandshake = { roomId: string; roomName: string; at: string; signature: string | null }
/** A person of the caller's network. `skrName` follows the rule of `Contact`. `metAt` is the first complete handshake. */
export type NetworkPerson = {
  address: string
  skrName: string | null
  verified: boolean
  demo: boolean
  metAt: string
  handshakes: NetworkHandshake[]
}
/**
 * `GET /me/network`: the people with whom the caller has at least one complete handshake, newest `metAt` first, at
 * most 500. A waiting handshake does not count. A person with a block in either direction, or a deleted profile, is
 * not in it. `handshakes` run newest first.
 */
export type NetworkResponse = { people: NetworkPerson[] }

/**
 * The price of one token and its logo, from CoinGecko. A field is null when CoinGecko does not know it or did not
 * answer: the app then shows the symbol only.
 */
export type TokenQuote = {
  token: string
  symbol: string
  imageUrl: string | null
  priceUsd: number | null
  change24hPct: number | null
}
/** The person behind a feed item: a member of the caller's network. */
export type FeedActor = { address: string; skrName: string | null; verified: boolean; demo: boolean }
/**
 * One item of the feed. `id` is stable (kind and keys) so that the app can de-duplicate; `at` is when it happened.
 * `holding`: the actor holds `token` for `holdDays` (at most 14) and their card shows both; `quote` is null when
 * CoinGecko did not answer. `event`: the actor was in a closed public room (not as a Ghost); `met` is their complete
 * handshakes in it. `badge`: the actor earned `badge`. A Ghost gives badge items only, because a badge is not card data.
 */
export type FeedItem =
  | {
      kind: 'holding'
      id: string
      at: string
      actor: FeedActor
      token: string
      symbol: string
      holdDays: number
      quote: TokenQuote | null
    }
  | { kind: 'event'; id: string; at: string; actor: FeedActor; roomId: string; roomName: string; met: number }
  | { kind: 'badge'; id: string; at: string; actor: FeedActor; badge: BadgeId }
/**
 * `GET /feed?cursor=`: the items of the caller's network, newest first (then by `id`, descending), 30 per page.
 * `nextCursor` is opaque and null on the last page. A holding is as fresh as the actor's last metrics build. Errors:
 * 400 `bad_request` (a cursor that this server did not give).
 */
export type FeedResponse = { items: FeedItem[]; nextCursor: string | null }

/**
 * Direct message limits. `maxChars` counts code points after the server trims the ends. `clientId` is the sender's
 * retry key: 1 to 64 of `A-Z a-z 0-9 _ -`. `page` is the size of one history page.
 */
export const DM_LIMITS = { maxChars: 1000, maxClientIdLength: 64, page: 50, maxThreads: 100 } as const
/**
 * One direct message. `id` grows on the server with every message and is never given again, so it orders a thread and
 * is the history cursor. `from` is the sender's address. `clientId` is the key that the sender gave, so a sender can
 * match its own message; the peer sees it too, so it must be random.
 */
export type DmMessage = { id: number; from: string; text: string; at: string; clientId: string }
/**
 * A thread in the inbox. `peer` is a member of the caller's network (the Contact name rule). `unread` counts the
 * messages from the peer after the caller's read mark. `peerReadUpTo` is the peer's read mark, always the `id` of one
 * of the caller's messages: the caller's messages with an `id` up to it are seen. 0 when the peer read nothing. The
 * mark only moves up: keep the highest value from this field and from `dm_read`.
 */
export type DmThread = { peer: FeedActor; last: DmMessage; unread: number; peerReadUpTo: number }
/**
 * `GET /dm`: the caller's threads, newest message first, at most `DM_LIMITS.maxThreads`. A thread with a block in
 * either direction is not in the list. A thread goes when either person deletes the account.
 */
export type DmInboxResponse = { threads: DmThread[] }
/**
 * `GET /dm/:address?before=<id>`: the messages with the person, newest first, `DM_LIMITS.page` per page, only messages
 * with an `id` below `before`. `nextBefore` is the `before` of the next page, or null on the last page. A network
 * member with no messages yet gives `[]`. `peerReadUpTo` is the peer's read mark, as in `DmThread`. Errors: 400
 * `bad_request` (`before` is not a whole number), 404 `not_found`
 * (no profile with this address, the caller's own address, or a block in either direction; the same 404 for all
 * three), 403 `not_in_network` (no complete handshake with the person, as `GET /me/network` counts it), 401
 * `unauthorized` (the caller's account went while the request waited).
 */
export type DmHistoryResponse = {
  peer: FeedActor
  messages: DmMessage[]
  nextBefore: number | null
  peerReadUpTo: number
}
/**
 * `POST /dm/:address`: sends `text` to a member of the caller's network. 201 with the new message; the same `clientId`
 * with the same text again gives 200 with the stored message and sends nothing. After the commit, both people's
 * sockets get `dm`, and the peer's phones get a push (`PushData`). With the demo crew on, a demo person answers once
 * per message, about 2 s later. Errors: 400
 * `bad_request` (text with nothing that shows, more than `DM_LIMITS.maxChars`, a control character other than a tab,
 * a line feed or a carriage return, a bidi embedding, override or isolate, a lone surrogate, more than 10 combining
 * marks in a row, a bad `clientId`, or a `clientId` already used for another text), then the errors of
 * `DmHistoryResponse`.
 */
export type DmSendRequest = { text: string; clientId: string }
export type DmSendResponse = { message: DmMessage }
/**
 * `PUT /dm/:address/read`: moves the caller's read mark of the thread up to `upTo`, never past the newest message from
 * the person and never down. 204, also when there is no thread yet. When the mark moves up, the peer's sockets get
 * `dm_read`. A demo person reads up to the newest message just before it answers. Errors: 400 `bad_request` (`upTo`
 * is not a whole number), then the errors of `DmHistoryResponse`.
 */
export type DmReadRequest = { upTo: number }

/**
 * Push limits. A token is an FCM registration token: `minTokenLength` to `maxTokenLength` of `A-Z a-z 0-9 _ : -`. A
 * profile keeps its `maxTokens` newest tokens, one per phone.
 */
export const PUSH_LIMITS = { minTokenLength: 32, maxTokenLength: 1024, maxTokens: 5 } as const
/**
 * `PUT /me/push-token`: keeps the FCM registration token of this phone for the caller, so a new direct message shows
 * as a notification while the app is closed. A token belongs to one profile: a sign-in with another wallet on the same
 * phone moves it. Send it at each app start while signed in, after each sign-in, and when FCM gives a new one. 204.
 * Errors: 400 `bad_request` (not a token as `PUSH_LIMITS` says), 401 `unauthorized` or `session_expired`.
 * `DELETE /me/push-token` with the same body, at each sign-out, also when the session already ended: it needs no
 * session, because the token is the proof. 204, also for an unknown token. Errors: 400 `bad_request`.
 */
export type PushTokenRequest = { token: string }
/**
 * The data of a push. A `dm` push comes when `peer` sends the caller a message: the title is the sender's `.skr` name
 * or the address shortened to its first and last 4 characters, the body is "Sent you a message.", never the text. It
 * uses the Android channel `messages` and the tag `dm:<peer>`, so a newer message from one person replaces the older
 * notification. A tap opens the thread with `peer`. A token that FCM calls dead is deleted; the app sends it again at
 * its next start. A `wave`, `wave_accepted` or `handshake` push comes when `address` waves at the caller, accepts the
 * caller's wave, or completes a handshake, in room `roomId`. The title is the sender's name; the body is fixed text and
 * names the room only for a wave. They use the Android channel `waves` and the tag `<t>:<address>`. A tap opens the
 * room (wave, wave_accepted) or the profile of `address` (handshake).
 */
export type PushData =
  { t: 'dm'; peer: string } | { t: 'wave' | 'wave_accepted' | 'handshake'; roomId: string; address: string }

/** The card of another person, as their card rule shows it now: a holding has only the fields their switches allow. */
export type ProfileCard = Omit<Card, 'holdings' | 'quotes'> & { holdings: Partial<TokenMetrics>[] }
/**
 * `GET /profiles/:address`. `connections` counts the people with whom this person has a complete handshake. Outside
 * the network of the caller (rule 3.2) `card` is null, `sharedTokens`, `events`, `handshakes` and `quotes` are empty,
 * and `skrName` shows only when the person has their name switch on and is no Ghost. `events` are closed public rooms
 * where the person was not a Ghost, newest first, at most 20. `handshakes` are those with the caller, newest first.
 * Errors: 404 `not_found` for an unknown address, a block in either direction, and the address of the caller.
 */
export type ProfileView = {
  address: string
  verified: boolean
  demo: boolean
  skrName: string | null
  connections: number
  inNetwork: boolean
  card: ProfileCard | null
  sharedTokens: string[]
  events: { roomId: string; roomName: string; at: string }[]
  handshakes: NetworkHandshake[]
  quotes: TokenQuote[]
}
export type QuestId = 'top-token' | 'diamond-hand' | 'other-dna' | 'five-hands'
/**
 * One room quest of the caller. `progress` counts different people met by a completed handshake in this room, at most
 * `target`. A handshake counts only when, at the moment it completes, both people are in the room and the caller
 * A handshake counts from the card visible to the caller when both participants are in the room. Hidden fields do not count.
 */
export type Quest = { id: QuestId; title: string; progress: number; target: number; badge: BadgeId }
/** `GET /rooms/:id/quests`: the four quests of the caller in this room. Errors: 404 `not_found` (no room with this ID). */
export type QuestsResponse = { quests: Quest[] }
/**
 * `skrName` is shown when visible on the member's card, and always on the caller's own row.
 */
export type LeaderboardEntry = { address: string; skrName?: string | null; handshakes: number; demo: boolean }
/**
 * `GET /rooms/:id/leaderboard`: the Social and Open members in the room now whom the caller sees, and the caller
 * unless it is a Ghost, sorted by completed handshakes in this room (then by address, in code-unit order). A count
 * includes handshakes with people whom the caller does not see now, and it drops when one of the two deletes the
 * account. `sharedBag` is the Shared Bag that the room shows. Errors: 403 `forbidden` (the caller is not in the
 * room).
 */
export type LeaderboardResponse = { handshakes: LeaderboardEntry[]; sharedBag: SharedToken[] }

/** The input limits the backend checks. The app checks the same values before it sends. */
export const ROOM_LIMITS = {
  minRadiusM: 50,
  maxRadiusM: 500,
  maxNameLength: 60,
  maxMeetPointLength: 80,
  /** Counted in code points, as `DM_LIMITS.maxChars`. */
  maxDescriptionLength: 280,
} as const

/**
 * The close codes of the `/ws` socket. `replaced`: the profile opened a fourth socket, so the oldest closed.
 * `rateLimited`: more than 20 messages in one second. On `sessionExpired`, sign in again, except during `DELETE /me`.
 */
export const WS_CLOSE = { sessionExpired: 4001, replaced: 4002, rateLimited: 4008 } as const

/**
 * `isPublic: true` needs `Profile.verified`; else 403 `not_verified`. The app shows the switch only to a verified user.
 * `description` is optional: trimmed, empty or missing is stored as null. It follows the direct message text rule:
 * at most `ROOM_LIMITS.maxDescriptionLength` code points, something that shows, no control character other than a tab
 * or a line break, no bidi embedding, override or isolate, no lone surrogate and at most 10 combining marks in a row;
 * else 400 `bad_request`.
 */
export type CreateRoomRequest = {
  name: string
  description?: string
  lat: number
  lng: number
  radiusM: number
  isPublic: boolean
}
export type JoinRequest = {
  lat: number
  lng: number
  accuracyM: number
  mocked: boolean
  preset: Preset
  meetPoint?: string
}
export type PrivacyUpdate = { preset: Preset; toggles: Partial<Toggles>; autoApprove: boolean; hiddenTokens: string[] }

/** `url` is the link in the room QR. */
export type CreateRoomResponse = { roomId: string; url: string }
/** `members` holds the other members as this caller sees them; Ghost members are only in `aggregates`. */
export type JoinResponse = { room: Room; aggregates: Aggregates; members: VisibleMember[] }
/** `GET /rooms/public?limit=&cursor=`: a newest-first page of open public rooms; `nextCursor` is null on the last page. No user position goes to the server. */
export type PublicRoomsResponse = { rooms: PublicRoom[]; nextCursor: string | null }
/** `GET /rooms/public?bbox=minLng,minLat,maxLng,maxLat`: the open public rooms in the map view (at most 200); `truncated` means more matched. */
export type PublicRoomsMapResponse = { rooms: PublicRoom[]; truncated: boolean }
/** A public room after it closed: its center is gone. */
export type PastRoom = { id: string; name: string; description: string | null; radiusM: number; closedAt: string }
/**
 * `GET /rooms/:id/public`: spectate a public room without signing in. An open room gives its live numbers and
 * `recordedAt: null`. A closed room, or one past `closesAt` that the server did not close yet, gives the numbers it
 * showed with the most members, recorded at `recordedAt`: show "Recorded at <room name>, <date>". On the same member
 * count, numbers with a Shared Bag or a room PnL win, and else the later ones. `pulsePct` of a closed room is the
 * value of the last room update at that time. Error: 404 `not_found` (no public room with this ID, its host has no
 * Genesis Token now or deleted the account, or a closed room that never showed numbers because it never had 3
 * members). `quotes` holds the logo of each Shared Bag token.
 */
export type SpectateResponse =
  | { room: Room; aggregates: Aggregates; quotes: TokenQuote[]; recordedAt: null }
  | { room: PastRoom; aggregates: Aggregates; quotes: TokenQuote[]; recordedAt: string }

export type JoinError = 'room_closed' | 'mocked_location' | 'coarse_location' | 'outside_radius'

export type ApiErrorCode =
  | JoinError
  | 'bad_request'
  | 'bad_radius'
  | 'bad_description'
  | 'unauthorized'
  | 'session_expired'
  | 'nonce_used'
  | 'nonce_expired'
  | 'bad_signature'
  | 'forbidden'
  | 'not_verified'
  | 'not_found'
  | 'not_in_network'
  | 'payload_too_large'
  | 'rate_limited'
  | 'too_many_waves'
  | 'wave_expired'
  | 'tx_used'
  | 'tx_not_found'
  | 'wrong_signer'
  | 'upstream_error'
  | 'internal'

/** The body of every error response. `retryAfter` (seconds) comes with the 429 of `POST /me/holdings/refresh`. */
export type ApiError = { error: ApiErrorCode; message: string; retryAfter?: number }

/** A wave as the caller sees it. A declined wave stays `pending` to its sender until it expires. */
export type WaveStatus = 'pending' | 'accepted'
/**
 * `POST /rooms/:id/waves { to }`, `to` the address of a member that the caller sees in the room. One pair has one
 * open wave per room: a second wave, either way, gives the open wave again, and a wave back to a person whose wave is
 * pending accepts it. `accepted` at once also when the target turned auto-approve on and the caller is verified.
 * `contact` is the target's contact when `accepted`, else null. Errors: 400 `bad_request` (no `to`), 403 `forbidden`
 * (caller not in the room, or a Ghost in it), 404 `not_found` (no such visible member: a Ghost, a blocked member or
 * the caller), 429 `too_many_waves` (5 pending waves in the last 10 minutes).
 */
export type WaveResponse = { waveId: string; status: WaveStatus; contact: Contact | null }
/**
 * `POST /waves/:id/accept`, by the target only, while it sees the sender's card in the room: the contact of the
 * sender; the sender gets `wave_accepted` with the contact of the target. A second accept gives the same contact.
 * Errors: 404 `not_found` (no wave to the caller, declined, a block between the two, or the sender is now a Ghost or
 * out of the room), 410 `wave_expired` (pending for 10 minutes).
 * `POST /waves/:id/decline`, by the target only, answers 204 and tells the sender nothing; a decline of an accepted
 * wave changes nothing. Error: 404 `not_found` (no wave to the caller).
 */
export type AcceptWaveResponse = { contact: Contact }
/**
 * `sealed` means the wave's handshake is complete; only the waves endpoint sets it.
 */
export type RoomWave = {
  waveId: string
  from: string
  to: string
  status: WaveStatus
  contact: Contact | null
  sealed?: boolean
}
/**
 * `GET /rooms/:id/waves`: the caller's waves in the room, newest first: the accepted ones and the ones from the last
 * 10 minutes, at most 200. It gives again what a lost `wave` or `wave_accepted` message held; call it after the
 * socket opens again. A wave that the caller declined is not in it.
 */
export type RoomWavesResponse = { waves: RoomWave[] }
export type HandshakeStatus = 'waiting' | 'complete'
/**
 * `POST /handshakes { waveId }`, by either person of an accepted wave: the memo to sign in a transaction of the
 * memo program `MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`. The same wave gives the same handshake. Error: 404
 * `not_found` (no accepted wave of the caller, or a block between the two). Both people sign the same memo, so the
 * chain shows that their two wallets share one handshake; it does not show the room, the time or the place.
 */
export type HandshakeResponse = { handshakeId: string; memo: string }
/**
 * `POST /handshakes/:id/confirm { txSignature }`: the backend reads the transaction on its cluster. `complete` once both
 * people sent a valid one; both get a `handshake` message. A second confirm by the same person gives the status, so
 * it also gives again a lost `handshake` message. Errors: 400 `bad_request` (not a signature, a failed transaction,
 * or no memo of this handshake), 400 `wrong_signer` (the caller did not sign it), 404 `not_found` (no handshake of
 * the caller, or a block between the two), 404 `tx_not_found` (the transaction is not onchain yet: try again after
 * 2, 4 and 8 seconds), 409 `tx_used` (the signature already counted), 502 `upstream_error` (Solana RPC).
 */
export type ConfirmHandshakeResponse = { status: HandshakeStatus }
/**
 * `POST /blocks { address }` answers 204. The two people stop seeing each other at once: room views, pins and wave
 * lists; waves, accepts and handshakes between them stop. A second block changes nothing. There is no unblock. An
 * address with no account also gets 204, and nothing is stored, so the answer does not tell whether a wallet uses
 * Tailseek. Errors: 400 `bad_request` (not a Solana address, or your own).
 */
export type BlockRequest = { address: string }
/**
 * `POST /reports { address, roomId?, reason }` answers 204. `reason` is 1 to 500 characters (Unicode code points)
 * after trimming. A reporter keeps one report per address: a new one replaces the old one. An address with no account
 * also gets 204, and nothing is stored. Errors: 400 `bad_request` (no reason, a reason over 500 characters, not a
 * Solana address, or your own), 404 `not_found` (no room with this `roomId`).
 */
export type ReportRequest = { address: string; roomId?: string | null; reason: string }
export type RemovedReason = 'outside' | 'timeout' | 'closed'
/**
 * HTTP heartbeat for a room without an open room socket. `removed` is null, `outside`, or `timeout`.
 */
export type HeartbeatRequest = { inside: boolean }
export type HeartbeatResponse = { removed: RemovedReason | null }

export type WsClientMessage =
  { t: 'hb'; roomId: string; inside: boolean } | { t: 'pos'; roomId: string; lat: number; lng: number }

export type WsServerMessage =
  | { t: 'room'; aggregates: Aggregates; members: VisibleMember[] }
  /**
   * The Room Pulse of `Aggregates.pulsePct`, at most every 5 seconds and only when it changed; none below 3 members or
   * while a recount waits. `ts` in epoch milliseconds.
   */
  | { t: 'pulse'; roomId: string; pct: number; ts: number }
  | { t: 'pin'; address: string; dxM: number; dyM: number }
  | { t: 'wave'; waveId: string; from: string }
  | { t: 'wave_accepted'; waveId: string; contact: Contact }
  | { t: 'handshake'; handshakeId: string; status: HandshakeStatus }
  | { t: 'removed'; roomId: string; reason: RemovedReason }
  /**
   * The new progress of a quest of the receiver, after the `handshake` message of the handshake that completed it.
   * None after the target. A lost message does not come again: `GET /rooms/:id/quests` gives the progress.
   */
  | { t: 'quest'; roomId: string; questId: QuestId; progress: number }
  /**
   * A new direct message in the thread with `peer` (the other person's address), to both people's sockets. A lost
   * message does not come again: `GET /dm/:address` gives the thread.
   */
  | { t: 'dm'; peer: string; message: DmMessage }
  /**
   * The read mark of `peer` (the reader's address) moved up to `upTo`: the receiver's messages in that thread with an
   * `id` up to it are seen. Only to the other person's sockets. A lost message does not come again:
   * `GET /dm/:address` gives `peerReadUpTo`. Keep the highest value: a slower HTTP answer can hold an older mark.
   */
  | { t: 'dm_read'; peer: string; upTo: number }

/** A person in a recap: the name follows the Contact rule (a completed handshake with the caller). */
export type RecapPerson = FeedActor
/**
 * `GET /rooms/:id/recap`: the numbers of a room the caller joined, open or closed. `peakMembers`, `topTokens` (the
 * first 3 tokens of the recorded Shared Bag, with a quote) and the two percentages come from the snapshot with the most
 * members; with no snapshot (fewer than 3 members) `peakMembers` is 0, `topTokens` is `[]` and the percentages are
 * null. `handshakes` counts the complete handshakes in the room. `topHandshaker` is the member with the most of them
 * who was not a Ghost at the last privacy change and has no block with the caller, or null when nobody has one. `you`
 * counts the caller's complete handshakes in the room, with the people met, minus blocks and deleted profiles. Errors:
 * 404 `not_found` (no such room, or the caller never joined it).
 */
export type RecapResponse = {
  room: {
    id: string
    name: string
    description: string | null
    isPublic: boolean
    createdAt: string
    closedAt: string | null
  }
  peakMembers: number
  handshakes: number
  topTokens: (SharedToken & { quote: TokenQuote | null })[]
  roomPnlPct: number | null
  pulsePct: number | null
  topHandshaker: LeaderboardEntry | null
  you: { handshakes: number; met: RecapPerson[] }
}
export type TopToken = { token: string; symbol: string; events: number; holders: number; quote: TokenQuote | null }
/**
 * `GET /explore/top-tokens` (no session): the tokens of the Shared Bags that public rooms recorded in the last 7 days
 * (`since`). `events` counts the rooms with the token, `holders` sums their holders. Sorted by `events`, `holders`,
 * symbol, then mint; at most 10. The answer is cached for 5 minutes. A CoinGecko failure gives null quotes. `demo` is
 * set when a demo room counted, which happens only while the server has `DEMO_CREW=1`.
 */
export type TopTokensResponse = { tokens: TopToken[]; since: string; demo?: true }
/**
 * `GET /explore/trending` (no session): the top 5 trending Solana tokens of CoinGecko's on-chain trending pools, by the
 * base token of each pool, without duplicates and stablecoins. `heldAtEvents` counts the public rooms of the last 7
 * days whose Shared Bag had the token. Cached for 5 minutes. A CoinGecko failure gives `{ tokens: [] }`, never 5xx.
 */
export type TrendingToken = TokenQuote & { heldAtEvents: number }
export type TrendingResponse = { tokens: TrendingToken[] }
/** A room whose Shared Bag had the token. The optional numbers are what the room recorded; only a `live` (open) room has `lat`/`lng`. */
export type TokenEventRoom = {
  id: string
  name: string
  holders: number
  recordedAt: string
  demo?: true
  live?: true
  memberCount?: number
  avgHoldDays?: number | null
  tiers?: TierCounts
  dipBuyers?: number
  roomPnlPct?: number | null
  lat?: number
  lng?: number
}
/** `avgHoldDays` weighs each room by its holders; the `live*` fields count the open rooms. */
export type TokenEventStats = {
  avgHoldDays: number | null
  tiers: TierCounts
  dipBuyers: number
  liveEvents: number
  liveHolders: number
}
/**
 * `GET /explore/tokens/:mint` (no session): one token at events — the same window and rules as top tokens. `events`
 * counts the public rooms whose Shared Bag had the token (all of them, not only the listed ones), `holders` sums their
 * holders, and `rooms` lists them newest `(recordedAt, id)` first, at most 20. `nextCursor` asks
 * `GET /explore/tokens/:mint/rooms` for the rest, and is null when there is none. A stablecoin is answered too. `symbol` is the recorded one (the same as top tokens),
 * else CoinGecko's. `quote` is null when CoinGecko does not know the token or did not answer, and for a mint that has
 * no events and is not trending. A mint with no events gives `events: 0` and no rooms. `demo` marks a demo room, and
 * the answer when one counted (only with `DEMO_CREW=1`). The rooms come from one scan of the window cached 5 minutes,
 * the quote is cached 5 minutes per token. Errors: 400 `bad_request` (not a Solana address).
 */
export type TokenDetailResponse = {
  token: string
  symbol: string | null
  quote: TokenQuote | null
  events: number
  holders: number
  rooms: TokenEventRoom[]
  /** Absent from a server older than paging. */
  nextCursor?: string | null
  /** Open rooms, most holders first, at most 10. */
  liveRooms?: TokenEventRoom[]
  /** Absent from an older server. */
  stats?: TokenEventStats
  since: string
  demo?: true
}
/** A field is null (or empty) when the source has no value: never 0. `listed` = all-market figures (CoinGecko), else pool figures (GeckoTerminal). */
export type TokenMarket = {
  listed: boolean
  priceUsd: number | null
  change1hPct: number | null
  change24hPct: number | null
  change7dPct: number | null
  change30dPct: number | null
  marketCapUsd: number | null
  fdvUsd: number | null
  volume24hUsd: number | null
  liquidityUsd: number | null
  circulatingSupply: number | null
  totalSupply: number | null
  athUsd: number | null
  athChangePct: number | null
  athAt: string | null
  holders: number | null
  topPool: { name: string; dex: string | null } | null
  categories: string[]
  website: string | null
  twitter: string | null
}
/** `GET /explore/tokens/:mint/market` (no session). `market` is null for a mint with no events that is not trending, or unknown to CoinGecko. 400, 502. */
export type TokenMarketResponse = { token: string; market: TokenMarket | null }
export const CHART_RANGES = ['24h', '7d', '30d', '1y'] as const
export type ChartRange = (typeof CHART_RANGES)[number]
/** `GET /explore/tokens/:mint/chart?range=` (no session): `[ms, usd]` points, oldest first, at most 200; none and `source: null` without history. 400, 502. */
export type TokenChartResponse = {
  token: string
  range: ChartRange
  source: 'coingecko' | 'geckoterminal' | null
  points: [number, number][]
}
/**
 * `GET /explore/tokens/:mint/rooms?cursor=` (no session): the next 20 rooms of a token detail after `cursor`, newest
 * `(recordedAt, id)` first; no cursor gives the first 20. `nextCursor` is opaque and null on the last page. The rooms
 * come from the same cached scan as the detail, so a room recorded since the scan shows after at most 5 minutes. `demo`
 * is set when a listed room is a demo room. Errors: 400 `bad_request` (not a Solana address, or a bad cursor).
 */
export type TokenRoomsResponse = { rooms: TokenEventRoom[]; nextCursor: string | null; demo?: true }

/**
 * One token of the IRL Index, ranked as top tokens ranks (events, holders, symbol, then mint). `sharePct` is `holders`
 * as a % of `totals.people`, with 1 decimal, at most 100 (a person in two rooms is two holders), and null when
 * `totals.people` is. `prevRank` is the rank in the previous week's top 25, or null when it was not in it: then
 * `movement` is `new` and `delta` is 0. Otherwise `delta` is `prevRank - rank`, so `up` is positive.
 */
export type IndexToken = {
  rank: number
  token: string
  symbol: string
  holders: number
  events: number
  sharePct: number | null
  quote: TokenQuote | null
  prevRank: number | null
  movement: 'up' | 'down' | 'same' | 'new'
  delta: number
}
/** A room of `IndexResponse.mostHeldAt`, with the holders of the token in it. */
export type IndexRoom = { id: string; name: string; holders: number; demo?: true }
/**
 * `GET /explore/index` (no session): the IRL Index, the top 25 Shared Bag tokens of the public rooms recorded in this
 * ISO week. The week runs Monday 00:00 to the next Monday 00:00 in Asia/Jakarta (UTC+7); `startsAt` and `endsAt` are
 * UTC. `totals.events` counts the rooms of the week, `totals.people` the distinct profiles that joined them and were
 * not a Ghost, or null below 10, so that a small week never shows one person's holdings as a share. `newThisWeek` lists
 * the mints with movement `new`, in rank order. `mostHeldAt` is the #1 token with its top 4 rooms by holders, or null
 * when no token ranks. The answer is cached 5 minutes; a CoinGecko failure gives null quotes. Last week's ranks are
 * stored at the first request of the week and never change after. `demo` is set when a demo room counted this week or
 * last, only with `DEMO_CREW=1`.
 */
export type IndexResponse = {
  week: { number: number; year: number; startsAt: string; endsAt: string }
  totals: { people: number | null; events: number }
  tokens: IndexToken[]
  newThisWeek: string[]
  mostHeldAt: { token: string; rooms: IndexRoom[] } | null
  demo?: true
}

/** `GET /config` (no session): the switches of this server. `demoCrew` is true when `POST /rooms/:id/demo-crew` is on. */
export type ConfigResponse = { demoCrew: boolean; cluster: 'mainnet' | 'devnet' }
/**
 * `POST /rooms/:id/demo-crew` (session): adds three demo people to an open room the caller is in, once per room; a
 * second call answers the same crew. `members` are their addresses. A wave to a demo person is accepted after 2 s, one
 * of them waves at the caller about 8 s after they join, and a handshake with one completes on the caller's memo alone.
 * The room becomes a demo room: while the feature is on, `GET /rooms/public` lists it with `demo`, and it counts in
 * `GET /explore/top-tokens` (with `demo`) and the `heldAtEvents` of `GET /explore/trending`. Errors: 404 `not_found` (no room, room closed, caller not a member, or the
 * feature is off).
 */
export type DemoCrewResponse = { members: string[] }
