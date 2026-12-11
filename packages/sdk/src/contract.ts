export type Preset = 'ghost' | 'social' | 'open'
export type Tier = 'diamond' | 'paper' | 'rock' | 'tourist'
export type MetricsStatus = 'pending' | 'partial' | 'ready'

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

/** Verify against the stored address so a different wallet cannot complete the challenge. */
export type SignInOutputBody = { signature: number[]; signedMessage: number[] }

export type VerifyRequest = { signInInput: SignInInput; signInOutput: SignInOutputBody }
export type VerifyResponse = { token: string; profile: Profile }
/** Hold off on a new sign-in because the deletion socket close can arrive before the HTTP response. */
/** Preserve others' blocks so a new account for the wallet cannot bypass them. */
export type MeResponse = { profile: Profile; metricsStatus: MetricsStatus }
export const LEGAL_PATHS = { privacy: '/legal/privacy', terms: '/legal/terms' } as const

/** Omit exact positions from picker rows because selecting visibility does not require amounts. */
export type PickerHolding = { token: string; symbol: string; holdDays: number | null; isStable: boolean }
/** Limit manual wallet refreshes per profile to protect the upstream request budget. */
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

export type Card = {
  holdings: TokenMetrics[]
  narrativeDna: NarrativeSlice[]
  badges: Badge[]
  metricsStatus: MetricsStatus
  quotes: TokenQuote[]
}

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

export type RoomTopToken = { mint: string; symbol: string; imageUrl: string | null }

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

/** Count only visible tiers so aggregates cannot expose a hidden metric. */
export type TierCounts = Partial<Record<Tier, number>>
/** Count a field only when its owner shares it so aggregate counts cannot leak hidden metrics. */
export type SharedToken = {
  token: string
  symbol: string
  holders: number
  avgHoldDays: number | null
  tiers?: TierCounts
  dipBuyers?: number
}

/** Gate PnL updates on multiple changed contributions so subtraction cannot reveal one person's result. */
export type Aggregates = {
  memberCount: number
  ghostCount: number
  sharedBag: SharedToken[]
  roomPnlPct: number | null
  fearGreed: number | null
  pulsePct: number | null
}

export type ValueBucket = '<$100' | '$100–1K' | '$1K–10K' | '$10K–100K' | '$100K+'

/** Omit fields the caller cannot see so the payload does not disclose private card data. */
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

export type MemberView = VisibleMember & { quotes: TokenQuote[] }

/** Restrict quotes to members so the endpoint cannot be used to inspect a private room's holdings. */
export type RoomQuotesResponse = { quotes: TokenQuote[] }

export type Contact = { address: string; skrName: string | null; meetPoint: string | null; demo: boolean }
/** Keep the caller's own signature so opening the explorer does not expose unused demo markers. */
export type NetworkHandshake = { roomId: string; roomName: string; at: string; signature: string | null }
export type NetworkPerson = {
  address: string
  skrName: string | null
  verified: boolean
  demo: boolean
  metAt: string
  handshakes: NetworkHandshake[]
}
/** Exclude blocked and deleted profiles so an earlier handshake cannot restore access. */
export type NetworkResponse = { people: NetworkPerson[] }

export type TokenQuote = {
  token: string
  symbol: string
  imageUrl: string | null
  priceUsd: number | null
  change24hPct: number | null
}
export type FeedActor = { address: string; skrName: string | null; verified: boolean; demo: boolean }
/** Keep IDs stable so paginated refreshes can de-duplicate feed items. */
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
export type FeedResponse = { items: FeedItem[]; nextCursor: string | null }

/** Reuse client IDs on retries so a lost response cannot duplicate a message. */
export const DM_LIMITS = { maxChars: 1000, maxClientIdLength: 64, page: 50, maxThreads: 100 } as const
/** Use a random retry ID because the peer can see it too. */
export type DmMessage = { id: number; from: string; text: string; at: string; clientId: string }
/** Keep the highest mark so an older response cannot mark a seen message unread. */
export type DmThread = { peer: FeedActor; last: DmMessage; unread: number; peerReadUpTo: number }
/** Hide threads across blocks so the inbox cannot bypass a privacy choice. */
export type DmInboxResponse = { threads: DmThread[] }
/** Use the same missing response for blocks and missing profiles so callers cannot tell them apart. */
export type DmHistoryResponse = {
  peer: FeedActor
  messages: DmMessage[]
  nextBefore: number | null
  peerReadUpTo: number
}
/** Reuse the client ID on a retry so the peer receives at most one delivery for that message. */
export type DmSendRequest = { text: string; clientId: string }
export type DmSendResponse = { message: DmMessage }
/** Keep read marks monotonic so stale clients cannot make seen messages unread. */
export type DmReadRequest = { upTo: number }

export const PUSH_LIMITS = { minTokenLength: 32, maxTokenLength: 1024, maxTokens: 5 } as const
/** Allow token-based deletion after sessions end so a signed-out phone can stop notifications. */
export type PushTokenRequest = { token: string }
/** Omit message bodies from notifications so private text never appears on a lock screen. */
export type PushData =
  { t: 'dm'; peer: string } | { t: 'wave' | 'wave_accepted' | 'handshake'; roomId: string; address: string }

/** Include only visible holding fields so public profile cards respect the owner's switches. */
export type ProfileCard = Omit<Card, 'holdings' | 'quotes'> & { holdings: Partial<TokenMetrics>[] }
/** Hide cards outside the network and use 404 for blocks so profiles cannot bypass privacy settings. */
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
/** Credit visible fields only so quest progress cannot reveal holdings that someone hid. */
export type Quest = { id: QuestId; title: string; progress: number; target: number; badge: BadgeId }
export type QuestsResponse = { quests: Quest[] }
/** Use the caller's name on their own row without making it visible to other members. */
export type LeaderboardEntry = { address: string; skrName?: string | null; handshakes: number; demo: boolean }
/** Limit the leaderboard to visible members so ranks cannot identify Ghosts or blocked profiles. */
export type LeaderboardResponse = { handshakes: LeaderboardEntry[]; sharedBag: SharedToken[] }

/** Share limits so the app can catch inputs the server would reject before sending. */
export const ROOM_LIMITS = {
  minRadiusM: 50,
  maxRadiusM: 500,
  maxNameLength: 60,
  maxMeetPointLength: 80,
  /** Count code points so validation agrees on emoji in rooms and chats. */
  maxDescriptionLength: 280,
} as const

export const WS_CLOSE = { sessionExpired: 4001, replaced: 4002, rateLimited: 4008 } as const

/** Require verified hosts for public rooms so throwaway wallets cannot flood the map. */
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

export type CreateRoomResponse = { roomId: string; url: string }
/** Count Ghosts only in aggregates so membership responses do not identify them. */
export type JoinResponse = { room: Room; aggregates: Aggregates; members: VisibleMember[] }
/** List rooms without a location fix so browsing does not send a user's position. */
export type PublicRoomsResponse = { rooms: PublicRoom[]; nextCursor: string | null }
export type PublicRoomsMapResponse = { rooms: PublicRoom[]; truncated: boolean }
/** Erase coordinates on close so a room record does not retain its centre. */
export type PastRoom = { id: string; name: string; description: string | null; radiusM: number; closedAt: string }
/** Return only recorded aggregates so unauthenticated spectators cannot recover member data. */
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

export type ApiError = { error: ApiErrorCode; message: string; retryAfter?: number }

/** Leave declined waves pending for the sender so the target's decision stays private. */
export type WaveStatus = 'pending' | 'accepted'
/** Allow one open wave per pair so a reciprocal wave can safely accept the original. */
export type WaveResponse = { waveId: string; status: WaveStatus; contact: Contact | null }
/** Reveal contact details only while the recipient still sees the sender's card. */
export type AcceptWaveResponse = { contact: Contact }
export type RoomWave = {
  waveId: string
  from: string
  to: string
  status: WaveStatus
  contact: Contact | null
  sealed?: boolean
}
/** Re-read the wave list on reconnect because socket events can be lost. */
export type RoomWavesResponse = { waves: RoomWave[] }
export type HandshakeStatus = 'waiting' | 'complete'
/** Use a shared salted memo so on-chain verification does not reveal where or when people met. */
export type HandshakeResponse = { handshakeId: string; memo: string }
/** Retry a missing transaction because it may not have reached the backend's RPC yet. */
export type ConfirmHandshakeResponse = { status: HandshakeStatus }
/** Return identical results for known and unknown addresses so blocks cannot enumerate wallets. */
export type BlockRequest = { address: string }
/** Return identical results for known and unknown addresses so reports cannot enumerate wallets. */
export type ReportRequest = { address: string; roomId?: string | null; reason: string }
export type RemovedReason = 'outside' | 'timeout' | 'closed'
export type HeartbeatRequest = { inside: boolean }
export type HeartbeatResponse = { removed: RemovedReason | null }

export type WsClientMessage =
  { t: 'hb'; roomId: string; inside: boolean } | { t: 'pos'; roomId: string; lat: number; lng: number }

export type WsServerMessage =
  | { t: 'room'; aggregates: Aggregates; members: VisibleMember[] }
  /** Suppress pulse during small membership or recounts so it does not expose hidden contributions. */
  | { t: 'pulse'; roomId: string; pct: number; ts: number }
  | { t: 'pin'; address: string; dxM: number; dyM: number }
  | { t: 'wave'; waveId: string; from: string }
  | { t: 'wave_accepted'; waveId: string; contact: Contact }
  | { t: 'handshake'; handshakeId: string; status: HandshakeStatus }
  | { t: 'removed'; roomId: string; reason: RemovedReason }
  /** Refetch quests after a reconnect because the socket does not replay missed progress. */
  | { t: 'quest'; roomId: string; questId: QuestId; progress: number }
  /** Read history after a reconnect because the socket does not replay missed messages. */
  | { t: 'dm'; peer: string; message: DmMessage }
  /** Keep the highest read mark because an HTTP reply can arrive stale. */
  | { t: 'dm_read'; peer: string; upTo: number }

/** Use the contact rule so recaps respect who may see a participant's name. */
export type RecapPerson = FeedActor
/** Require a prior visit so a recap cannot reveal private room activity to outsiders. */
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
export type TopTokensResponse = { tokens: TopToken[]; since: string; demo?: true }
export type TrendingToken = TokenQuote & { heldAtEvents: number }
export type TrendingResponse = { tokens: TrendingToken[] }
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
export type TokenEventStats = {
  avgHoldDays: number | null
  tiers: TierCounts
  dipBuyers: number
  liveEvents: number
  liveHolders: number
}
/** Skip market lookups for unknown mints so public requests cannot spend upstream credits on them. */
export type TokenDetailResponse = {
  token: string
  symbol: string | null
  quote: TokenQuote | null
  events: number
  holders: number
  rooms: TokenEventRoom[]
  nextCursor?: string | null
  liveRooms?: TokenEventRoom[]
  stats?: TokenEventStats
  since: string
  demo?: true
}
/** Preserve missing market values so the UI cannot confuse unknown data with zero. */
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
export type TokenMarketResponse = { token: string; market: TokenMarket | null }
export const CHART_RANGES = ['24h', '7d', '30d', '1y'] as const
export type ChartRange = (typeof CHART_RANGES)[number]
export type TokenChartResponse = {
  token: string
  range: ChartRange
  source: 'coingecko' | 'geckoterminal' | null
  points: [number, number][]
}
/** Use the token detail's cached scan so paging cannot trigger an extra full scan. */
export type TokenRoomsResponse = { rooms: TokenEventRoom[]; nextCursor: string | null; demo?: true }

/** Cap holder share because one person can count in multiple rooms. */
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
export type IndexRoom = { id: string; name: string; holders: number; demo?: true }
/** Hide attendance and shares for small weeks so a rank cannot reveal one person's holdings. */
export type IndexResponse = {
  week: { number: number; year: number; startsAt: string; endsAt: string }
  totals: { people: number | null; events: number }
  tokens: IndexToken[]
  newThisWeek: string[]
  mostHeldAt: { token: string; rooms: IndexRoom[] } | null
  demo?: true
}

export type ConfigResponse = { demoCrew: boolean; cluster: 'mainnet' | 'devnet' }
/** Require room access so outside callers cannot add demo participants. */
export type DemoCrewResponse = { members: string[] }
