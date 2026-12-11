import { expect, spyOn, test } from 'bun:test'

import { createTasks } from '../tasks'
import { testDb, track } from '../test-db'
import { createPush, loadFcm, senderName } from './fcm'

const START = Date.parse('2026-12-12T10:00:00Z')
const SENDER = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU'
const FCM_SEND = 'https://fcm.googleapis.com/v1/projects/tailseek-test/messages:send'
const ACCOUNT = { projectId: 'tailseek-test', clientEmail: 'push@tailseek-test.iam.gserviceaccount.com' }
const phone = (name: string) => `token-${name}-${'a'.repeat(32)}`

/** A real RSA key pair, as a Firebase key file holds it, and the public key that checks its signatures. */
async function keyPair() {
  const pair = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  )
  const der = Buffer.from(await crypto.subtle.exportKey('pkcs8', pair.privateKey)).toString('base64')
  const pem = `-----BEGIN PRIVATE KEY-----\n${der.match(/.{1,64}/g)!.join('\n')}\n-----END PRIVATE KEY-----\n`
  return { pem, publicKey: pair.publicKey }
}

/** An FCM error answer, with the error code in `details` as FCM HTTP v1 gives it. */
const fcmError = (status: number, errorCode?: string) =>
  Response.json(
    {
      error: {
        code: status,
        details: errorCode ? [{ '@type': 'type.googleapis.com/google.firebase.fcm.v1.FcmError', errorCode }] : [],
      },
    },
    { status },
  )

/**
 * A push over a fake Google: the token endpoint gives `at-<n>` once `state.tokenGate` opens, or `state.tokenAnswer`,
 * and FCM answers each phone token with `answers[token]` (200 when absent; an answer may throw). `sent` holds each FCM
 * request, `asked` each token request body. `errors` runs a step and gives the sorted error log lines.
 */
async function setup(answers: Record<string, () => Response> = {}) {
  const { pem, publicKey } = await keyPair()
  const sender = await loadFcm({ ...ACCOUNT, privateKey: pem })
  const state = { clock: START, tokenAnswer: null as Response | null, tokenGate: Promise.resolve() }
  const asked: URLSearchParams[] = []
  const sent: { authorization: string; message: Record<string, unknown> }[] = []
  const fetch = async (input: string, init: RequestInit) => {
    expect(init.signal).toBeInstanceOf(AbortSignal)
    if (input === 'https://oauth2.googleapis.com/token') {
      asked.push(new URLSearchParams(String(init.body)))
      await state.tokenGate
      return state.tokenAnswer ?? Response.json({ access_token: `at-${asked.length}`, expires_in: 3600 })
    }
    expect(input).toBe(FCM_SEND)
    const { message } = JSON.parse(String(init.body)) as { message: Record<string, unknown> }
    sent.push({ authorization: (init.headers as Record<string, string>).authorization!, message })
    return answers[message.token as string]?.() ?? new Response('{}')
  }
  const tasks = track(createTasks())
  const push = createPush({ sender, db: testDb.db, write: testDb.write, tasks, now: () => state.clock, fetch })
  const phones = async (profileId: string, ...tokens: string[]) => {
    await testDb.db`insert into profiles (id, address, created_at) values (${profileId}, ${`addr-${profileId}`}, 'now')`
    for (const token of tokens)
      await testDb.db`insert into push_tokens (token, profile_id, updated_at) values (${token}, ${profileId}, 'now')`
  }
  const tokens = async () =>
    (await testDb.db<{ token: string }[]>`select token from push_tokens order by token`).map((row) => row.token)
  const errors = async (run: () => Promise<void>) => {
    const spy = spyOn(console, 'error').mockImplementation(() => {})
    try {
      await run()
      return spy.mock.calls.map((call) => call.join(' ')).sort()
    } finally {
      spy.mockRestore()
    }
  }
  const dm = async (to = 'bob') => {
    push.dm(to, { address: SENDER, skrName: null })
    await tasks.settle()
  }
  return { push, tasks, state, asked, sent, publicKey, phones, tokens, errors, dm }
}

test('a dm push goes to each phone of the receiver with the sender name and address, and no text', async () => {
  const t = await setup()
  await t.phones('bob', phone('bob-1'), phone('bob-2'))
  await t.phones('carol', phone('carol'))
  await t.dm()
  expect(t.sent.map((row) => row.message.token).sort()).toEqual([phone('bob-1'), phone('bob-2')])
  for (const { authorization, message } of t.sent) {
    expect(authorization).toBe('Bearer at-1')
    expect(message).toEqual({
      token: expect.any(String),
      notification: { title: '7xKX…gAsU', body: 'Sent you a message.' },
      data: { t: 'dm', peer: SENDER },
      android: { priority: 'HIGH', ttl: '86400s', notification: { channel_id: 'messages', tag: `dm:${SENDER}` } },
    })
  }
  expect(senderName({ address: SENDER, skrName: 'kai.skr' })).toBe('kai.skr')
})

test('wave, accepted wave and handshake pushes carry fixed text, the room and the waves channel', async () => {
  const t = await setup()
  await t.phones('bob', phone('bob'))
  await testDb.db`insert into rooms (id, host_profile_id, name, radius_m, is_public, created_at, closes_at)
    values ('r1', 'bob', 'A very long meetup name that does not fit', 50, false, 'now', 'now')`
  const from = { address: SENDER, skrName: 'kai.skr' }
  t.push.wave('bob', from, 'r1')
  t.push.waveAccepted('bob', from, 'r1')
  t.push.handshake('bob', from, 'r1')
  t.push.wave('bob', from, 'gone')
  await t.tasks.settle()
  const rows = t.sent.map(({ message }) => message as { notification: { title: string; body: string }; data: unknown })
  const by = (type: string) => rows.filter((row) => (row.data as { t: string }).t === type)
  expect(
    by('wave')
      .map((row) => row.notification.body)
      .sort(),
  ).toEqual([
    'Waved at you in A very long meetup name that…. Wave back within 10 min.',
    'Waved at you nearby. Wave back within 10 min.',
  ])
  expect(by('wave_accepted')[0]!.notification).toEqual({
    title: 'kai.skr',
    body: 'Accepted your wave. Find each other and shake hands.',
  })
  expect(by('handshake')[0]!.notification.body).toBe('You met. Sealed onchain.')
  expect(by('handshake')[0]!.data).toEqual({ t: 'handshake', roomId: 'r1', address: SENDER })
  const android = t.sent.map(({ message }) => message.android)
  expect(android).toContainEqual({
    priority: 'HIGH',
    ttl: '86400s',
    notification: { channel_id: 'waves', tag: `handshake:${SENDER}` },
  })
})

test('the access token is a signed service account assertion, kept until 5 minutes before it ends', async () => {
  const t = await setup()
  await t.phones('bob', phone('bob'))
  await t.dm()
  await t.dm()
  expect(t.asked).toHaveLength(1)
  expect(t.asked[0]!.get('grant_type')).toBe('urn:ietf:params:oauth:grant-type:jwt-bearer')
  const [header, claims, signature] = t.asked[0]!.get('assertion')!.split('.')
  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    t.publicKey,
    Buffer.from(signature!, 'base64url'),
    new TextEncoder().encode(`${header}.${claims}`),
  )
  expect(valid).toBe(true)
  expect(JSON.parse(Buffer.from(header!, 'base64url').toString())).toEqual({ alg: 'RS256', typ: 'JWT' })
  expect(JSON.parse(Buffer.from(claims!, 'base64url').toString())).toEqual({
    iss: ACCOUNT.clientEmail,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: START / 1000,
    exp: START / 1000 + 3600,
  })
  t.state.clock += 54 * 60_000
  await t.dm()
  expect(t.asked).toHaveLength(1)
  t.state.clock += 60_000
  await t.dm()
  expect(t.asked).toHaveLength(2)
  expect(t.sent.at(-1)!.authorization).toBe('Bearer at-2')
})

test('pushes that need a token while one is asked for wait for that one request', async () => {
  const t = await setup()
  await t.phones('bob', phone('bob'))
  let open = () => {}
  t.state.tokenGate = new Promise<void>((resolve) => (open = resolve))
  t.push.dm('bob', { address: SENDER, skrName: null })
  t.push.dm('bob', { address: SENDER, skrName: null })
  await Bun.sleep(50)
  open()
  await t.tasks.settle()
  expect(t.asked).toHaveLength(1)
  expect(t.sent).toHaveLength(2)
})

test('an unregistered or other-project token is deleted; any other failure keeps it and logs status and code only', async () => {
  const t = await setup({
    [phone('gone')]: () => fcmError(404, 'UNREGISTERED'),
    [phone('other-project')]: () => fcmError(403, 'SENDER_ID_MISMATCH'),
    [phone('no-code')]: () => fcmError(404),
    [phone('denied')]: () => fcmError(403),
    [phone('busy')]: () => fcmError(500, 'INTERNAL'),
    [phone('bad-body')]: () => new Response('not json', { status: 502 }),
    [phone('network')]: () => {
      throw new TypeError('network down')
    },
  })
  const all = ['gone', 'other-project', 'no-code', 'denied', 'busy', 'bad-body', 'network', 'ok'].map(phone)
  await t.phones('bob', ...all)
  const logged = await t.errors(() => t.dm())
  expect(t.sent).toHaveLength(8)
  const dead = [phone('gone'), phone('other-project')]
  expect(await t.tokens()).toEqual(all.filter((token) => !dead.includes(token)).sort())
  expect(logged).toEqual([
    'push failed: 403',
    'push failed: 404',
    'push failed: 500 INTERNAL',
    'push failed: 502',
    'push failed: TypeError',
  ])
})

test('a 401 drops the access token, so the next push asks for a new one', async () => {
  const t = await setup({ [phone('bob')]: () => fcmError(401) })
  await t.phones('bob', phone('bob'))
  await t.errors(async () => {
    await t.dm()
    await t.dm()
  })
  expect(t.asked).toHaveLength(2)
})

test('no phone asks nothing; a failed or empty token answer sends nothing, logs the status, and the next push asks again', async () => {
  const t = await setup()
  await t.phones('nobody')
  await t.dm('nobody')
  expect(t.asked).toHaveLength(0)
  await t.phones('bob', phone('bob'))
  t.state.tokenAnswer = Response.json({ error: 'invalid_grant' }, { status: 400 })
  expect(await t.errors(() => t.dm())).toEqual(['push access token failed: 400', 'push failed: Error'])
  for (const body of [{ expires_in: 3600 }, { access_token: 'at', expires_in: '3600' }]) {
    t.state.tokenAnswer = Response.json(body)
    expect(await t.errors(() => t.dm())).toEqual(['push access token failed: 200', 'push failed: Error'])
  }
  expect(t.sent).toHaveLength(0)
  t.state.tokenAnswer = null
  await t.dm()
  expect(t.asked).toHaveLength(4)
  expect(t.sent).toHaveLength(1)
})

test('a key that does not import turns push off with a warning that never shows the key; no account is off too', async () => {
  const warn = spyOn(console, 'warn').mockImplementation(() => {})
  try {
    const bad = '-----BEGIN PRIVATE KEY-----\nc2VjcmV0LWJ1dC1icm9rZW4=\n-----END PRIVATE KEY-----\n'
    expect(await loadFcm({ ...ACCOUNT, privateKey: bad })).toBeNull()
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls.flat().join(' ')).not.toContain('c2VjcmV0')
  } finally {
    warn.mockRestore()
  }
  expect(await loadFcm(null)).toBeNull()
})

test('without a sender a push does nothing and reads nothing', async () => {
  let calls = 0
  const tasks = track(createTasks())
  const push = createPush({
    sender: null,
    db: testDb.db,
    write: testDb.write,
    tasks,
    now: () => START,
    fetch: async () => (calls++, new Response('{}')),
  })
  push.dm('bob', { address: SENDER, skrName: null })
  await tasks.settle()
  expect(calls).toBe(0)
})
