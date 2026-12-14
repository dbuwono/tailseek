import type { PushData } from '@tailseek/sdk'

import type { Sql, Write } from '../db'
import { kindOf, once, type Tasks } from '../tasks'

export type FcmAccount = { projectId: string; clientEmail: string; privateKey: string }
export type FcmSender = { projectId: string; clientEmail: string; key: CryptoKey }
export type Push = {
  dm(profileId: string, from: Person): void
  wave(profileId: string, from: Person, roomId: string): void
  waveApproved(profileId: string, from: Person, roomId: string): void
  waveAccepted(profileId: string, from: Person, roomId: string): void
  handshake(profileId: string, from: Person, roomId: string): void
}
type Person = { address: string; skrName: string | null }

const NOOP: Push = { dm() {}, wave() {}, waveApproved() {}, waveAccepted() {}, handshake() {} }
const MAX_ROOM_NAME = 30

type Content = { title: string; body: string; channel: 'messages' | 'waves'; tag: string }

const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging'
const ACCESS_TTL_S = 3600
const ACCESS_MARGIN_MS = 5 * 60_000
/** Each Google request stops after 10 seconds, so a hung request never holds a push task. */
const TIMEOUT_MS = 10_000
const DEAD = new Set(['UNREGISTERED', 'SENDER_ID_MISMATCH'])

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')

export const senderName = ({ address, skrName }: { address: string; skrName: string | null }) =>
  skrName ?? `${address.slice(0, 4)}…${address.slice(-4)}`

/** Disable push on invalid signing credentials so chat still starts and the private key stays out of logs. */
export async function loadFcm(account: FcmAccount | null): Promise<FcmSender | null> {
  if (!account) return null
  try {
    const der = Buffer.from(account.privateKey.replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, ''), 'base64')
    const algorithm = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }
    const key = await crypto.subtle.importKey('pkcs8', der, algorithm, false, ['sign'])
    return { projectId: account.projectId, clientEmail: account.clientEmail, key }
  } catch {
    console.warn('FCM_SERVICE_ACCOUNT holds a private key that does not import. Push is off.')
    return null
  }
}

/** Use Web Crypto so signed assertions require no additional dependency. */
async function assertion(sender: FcmSender, nowMs: number) {
  const iat = Math.floor(nowMs / 1000)
  const claims = { iss: sender.clientEmail, scope: SCOPE, aud: TOKEN_URL, iat, exp: iat + ACCESS_TTL_S }
  const unsigned = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode(claims)}`
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', sender.key, new TextEncoder().encode(unsigned))
  return `${unsigned}.${Buffer.from(signature).toString('base64url')}`
}

async function errorCode(res: Response) {
  const body = (await res.json().catch(() => null)) as { error?: { details?: { errorCode?: unknown }[] } } | null
  const code = body?.error?.details?.find((detail) => typeof detail?.errorCode === 'string')?.errorCode
  return typeof code === 'string' ? code : null
}

/** Keep message text out of notifications and keep tokens and wallet addresses out of delivery logs. */
export function createPush({
  sender,
  db,
  write,
  tasks,
  now,
  fetch = globalThis.fetch,
}: {
  sender: FcmSender | null
  db: Sql
  write: Write
  tasks: Tasks
  now: () => number
  fetch?: (input: string, init: RequestInit) => Promise<Response>
}): Push {
  if (!sender) return NOOP
  const account = sender
  const sendUrl = `https://fcm.googleapis.com/v1/projects/${account.projectId}/messages:send`
  const asking = new Map<string, Promise<string>>()
  let access: { token: string; until: number } | undefined

  async function askAccess() {
    const res = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: await assertion(account, now()),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const body = (await res.json().catch(() => ({}))) as { access_token?: unknown; expires_in?: unknown }
    if (!res.ok || typeof body.access_token !== 'string' || typeof body.expires_in !== 'number') {
      console.error(`push access token failed: ${res.status}`)
      throw new Error('no access token')
    }
    access = { token: body.access_token, until: now() + body.expires_in * 1000 - ACCESS_MARGIN_MS }
    return body.access_token
  }

  const accessToken = () =>
    access && now() < access.until ? Promise.resolve(access.token) : once(asking, 'access', askAccess)

  async function send(token: string, { title, body, channel, tag }: Content, data: PushData, bearer: string) {
    const res = await fetch(sendUrl, {
      method: 'POST',
      headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        message: {
          token,
          notification: { title, body },
          data,
          android: { priority: 'HIGH', ttl: '86400s', notification: { channel_id: channel, tag } },
        },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (res.ok) return void (await res.body?.cancel())
    if (res.status === 401) access = undefined
    const code = await errorCode(res)
    if (code && DEAD.has(code)) await write((tx) => tx`delete from push_tokens where token = ${token}`)
    else console.error(`push failed: ${res.status} ${code ?? ''}`.trimEnd())
  }

  function notify(profileId: string, data: PushData, content: () => Promise<Content>) {
    tasks.run('push', async () => {
      const rows = await db<{ token: string }[]>`select token from push_tokens where profile_id = ${profileId}`
      if (rows.length === 0) return
      const bearer = await accessToken()
      const message = await content()
      await Promise.all(
        rows.map(({ token }) =>
          send(token, message, data, bearer).catch((error: unknown) => console.error(`push failed: ${kindOf(error)}`)),
        ),
      )
    })
  }

  const social =
    (t: 'wave' | 'wave_accepted' | 'handshake', body: (roomId: string) => Promise<string>): Push['wave'] =>
    (profileId, from, roomId) =>
      notify(profileId, { t, roomId, address: from.address }, async () => ({
        title: senderName(from),
        body: await body(roomId),
        channel: 'waves',
        tag: `${t}:${from.address}`,
      }))

  const waveBody = (next: string) => async (roomId: string) => {
    const [room] = await db<{ name: string }[]>`select name from rooms where id = ${roomId}`
    // the demo tag reads as noise on a lock screen and pushes the real name past the cut
    const name = room?.name.trim().replace(/^demo\s*·\s*/i, '')
    if (!name) return `Waved at you nearby. ${next}`
    const short = name.length > MAX_ROOM_NAME ? `${name.slice(0, MAX_ROOM_NAME - 1).trimEnd()}…` : name
    return `Waved at you in ${short}${short.endsWith('…') ? '' : '.'} ${next}`
  }

  return {
    dm: (profileId, from) =>
      notify(profileId, { t: 'dm', peer: from.address }, async () => ({
        title: senderName(from),
        body: 'Sent you a message.',
        channel: 'messages',
        tag: `dm:${from.address}`,
      })),
    wave: social('wave', waveBody('Wave back within 10 min.')),
    waveApproved: social('wave', waveBody('Auto-approved. Go say hi.')),
    waveAccepted: social('wave_accepted', async () => 'Accepted your wave. Find each other and shake hands.'),
    handshake: social('handshake', async () => 'You met. Sealed onchain.'),
  }
}
