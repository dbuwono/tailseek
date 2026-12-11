import {
  AccountRole,
  address,
  appendTransactionMessageInstruction,
  type Blockhash,
  compileTransaction,
  createTransactionMessage,
  getBase64Decoder,
  getTransactionEncoder,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
} from '@solana/kit'
import { SOL_MINT } from '@tailseek/sdk'
import { expect, test } from 'bun:test'

import { createApp } from '../app'
import { createSession } from '../auth/sessions'
import { makeDeps } from '../test-deps'
import { createJupiter } from './jupiter'
import { signsAlone, type Pay } from './routes'
import type { TradeWallet } from './wallet'

const JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const ACCOUNT = '9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin'
const OTHER = 'GT2zuHVaZQYZSyQMgJPLzvkmyztfyXg2NJunqFp4p3A4'
const MEMO = address('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr')

/** An unsigned transaction paid by `payer`, legacy unless `version` is 0; `cosigner` adds a second required signer. */
function unsignedTx(payer: string, cosigner?: string, version: 'legacy' | 0 = 'legacy') {
  const blockhash = { blockhash: '11111111111111111111111111111111' as Blockhash, lastValidBlockHeight: 0n }
  const accounts = cosigner ? [{ address: address(cosigner), role: AccountRole.READONLY_SIGNER }] : []
  const message = appendTransactionMessageInstruction(
    { programAddress: MEMO, accounts, data: new Uint8Array([104, 105]) },
    setTransactionMessageLifetimeUsingBlockhash(
      blockhash,
      setTransactionMessageFeePayer(address(payer), createTransactionMessage({ version })),
    ),
  )
  return getBase64Decoder().decode(getTransactionEncoder().encode(compileTransaction(message)))
}

type Answer = Response | (() => Promise<Response>)
type Call = { url: URL; init?: RequestInit }

/** A Jupiter that answers the quote and the swap as given and records each call. The quote echoes the asked pair. */
function jupiter({
  out = '30000000',
  impact = '0.0001',
  quote,
  swap,
}: { out?: string; impact?: string; quote?: Answer; swap?: Answer } = {}) {
  const calls: Call[] = []
  const client = createJupiter({
    apiKey: 'jup-key',
    fetch: async (input, init) => {
      const url = new URL(String(input))
      calls.push({ url, init })
      const given = url.pathname.endsWith('/quote') ? quote : swap
      if (given) return typeof given === 'function' ? given() : given
      if (url.pathname.endsWith('/quote')) {
        const q = url.searchParams
        return Response.json({
          inputMint: q.get('inputMint'),
          outputMint: q.get('outputMint'),
          inAmount: q.get('amount'),
          outAmount: out,
          priceImpactPct: impact,
          routePlan: [],
        })
      }
      const sent = JSON.parse(String(init?.body)) as { userPublicKey: string; asLegacyTransaction: boolean }
      const swapTransaction = unsignedTx(sent.userPublicKey, undefined, sent.asLegacyTransaction ? 'legacy' : 0)
      return Response.json({ swapTransaction, lastValidBlockHeight: 300, simulationError: null })
    },
  })
  return { client, calls }
}

/** Quotes that name every token by its first 3 letters and price SOL at 200 USD, as `metrics.quotes` answers. */
const named = async (tokens: { token: string }[]) =>
  tokens.map(({ token }) => ({
    token,
    symbol: token.slice(0, 3),
    imageUrl: null,
    priceUsd: token === SOL_MINT ? 200 : null,
    change24hPct: null,
  }))

const WALLET: TradeWallet = { lamports: 840_000_000n, amount: 24_800_000n, decimals: 6 }

function setup(pay: Partial<Pay> = {}, withQuotes = false) {
  return withDeps(pay, withQuotes).app
}

function withDeps(pay: Partial<Pay> = {}, withQuotes = false) {
  const deps = makeDeps({ now: () => 0 })
  const metrics = withQuotes ? { ...deps.metrics, quotes: named } : deps.metrics
  return { deps, app: createApp({ ...deps, metrics, pay: { ...deps.pay, wallet: async () => WALLET, ...pay } }) }
}

/** An app whose `ACCOUNT` profile is signed in: `tx` posts the trade body to /pay/tx with its token. */
async function signedIn(pay: Partial<Pay> = {}) {
  const { deps, app } = withDeps(pay)
  const [{ id }] = await deps.db<{ id: string }[]>`
    insert into profiles (id, address, created_at) values (${crypto.randomUUID()}, ${ACCOUNT}, 'now')
    on conflict (address) do update set address = excluded.address returning id`
  const token = await createSession(deps.db, id, 0)
  const tx = (body: unknown, auth = `Bearer ${token}`) =>
    app.request('/pay/tx', { ...post(body), headers: { ...post(body).headers, authorization: auth } })
  return { app, tx }
}

const post = (body: unknown = { account: ACCOUNT }) => ({
  method: 'POST',
  body: JSON.stringify(body),
  headers: { 'content-type': 'application/json', 'x-forwarded-for': '1.1.1.1' },
})

test('the GET names the app and its https icon for the wallet', async () => {
  const res = await setup().request('/pay/swap')
  expect(await res.json()).toEqual({ label: 'Tailseek', icon: 'https://api.tailseek.test/icon.png' })
})

test('a buy answers the unsigned Jupiter swap unchanged, for the account, with a message', async () => {
  const { client, calls } = jupiter()
  const res = await setup({ jupiter: client }, true).request(`/pay/swap?side=buy&mint=${JUP}&amount=100000000`, post())
  expect(res.status).toBe(200)
  const body = await res.json()
  expect(body).toEqual({ transaction: unsignedTx(ACCOUNT), message: 'Buy JUP with 0.1 SOL via Jupiter' })
  const [quote, swap] = calls
  expect(Object.fromEntries(quote!.url.searchParams)).toEqual({
    inputMint: SOL_MINT,
    outputMint: JUP,
    amount: '100000000',
    slippageBps: '100',
    restrictIntermediateTokens: 'true',
    asLegacyTransaction: 'true',
  })
  expect(new Headers(quote!.init?.headers).get('x-api-key')).toBe('jup-key')
  expect(quote!.init?.signal).toBeInstanceOf(AbortSignal)
  const sent = JSON.parse(String(swap!.init?.body))
  expect(sent).toMatchObject({ userPublicKey: ACCOUNT, wrapAndUnwrapSol: true, asLegacyTransaction: true })
  expect(sent.prioritizationFeeLamports.priorityLevelWithMaxLamports).toEqual({
    priorityLevel: 'high',
    maxLamports: 1_000_000,
  })
  expect(Object.keys(sent)).not.toContain('feeAccount')
})

test('a sell swaps the token into SOL and names what it gets', async () => {
  const { client, calls } = jupiter({ out: '136000000' })
  const res = await setup({ jupiter: client }).request(`/pay/swap?side=sell&mint=${JUP}&amount=5`, post())
  expect(await res.json()).toMatchObject({ message: 'Sell token for ~0.136 SOL via Jupiter' })
  expect(calls[0]!.url.searchParams.get('inputMint')).toBe(JUP)
  expect(calls[0]!.url.searchParams.get('outputMint')).toBe(SOL_MINT)
})

test('a swap moving the price more than 5 % is refused before Jupiter builds it; 4.9 % goes ahead', async () => {
  const path = `/pay/swap?side=buy&mint=${JUP}&amount=100000000`
  const high = jupiter({ impact: '0.051' })
  const refused = await setup({ jupiter: high.client }).request(path, post())
  expect([refused.status, await refused.json()]).toEqual([
    400,
    { error: 'bad_request', message: 'Price impact is too high for this amount. Try less.' },
  ])
  expect(high.calls.map((call) => call.url.pathname)).toEqual(['/swap/v1/quote'])
  const fine = jupiter({ impact: '0.049' })
  expect((await setup({ jupiter: fine.client }).request(path, post())).status).toBe(200)
  const quoted = await setup({ jupiter: jupiter({ impact: '0.051' }).client }).request(
    `/pay/quote?side=buy&mint=${JUP}&amount=100000000`,
  )
  expect(quoted.status).toBe(200)
})

test('every bad input is a 400 before Jupiter is called', async () => {
  const { client, calls } = jupiter()
  const app = setup({ jupiter: client })
  const bad = [
    `side=hold&mint=${JUP}&amount=100000000`,
    `side=buy&mint=${SOL_MINT}&amount=100000000`,
    `side=buy&mint=${USDC}&amount=100000000`,
    `side=buy&mint=nope&amount=100000000`,
    `side=buy&mint=${JUP}&amount=999999`,
    `side=buy&mint=${JUP}&amount=10000000001`,
    `side=buy&mint=${JUP}&amount=1.5`,
    `side=buy&mint=${JUP}&amount=-1`,
    `side=sell&mint=${JUP}&amount=0`,
    `side=sell&mint=${JUP}&amount=18446744073709551616`,
  ]
  for (const query of bad) {
    for (const res of [await app.request(`/pay/quote?${query}`), await app.request(`/pay/swap?${query}`, post())]) {
      expect(res.status).toBe(400)
      expect((await res.json()).error).toBe('bad_request')
    }
  }
  for (const body of [{}, { account: 'nope' }, 'text'])
    expect((await app.request(`/pay/swap?side=buy&mint=${JUP}&amount=100000000`, post(body))).status).toBe(400)
  expect(calls).toHaveLength(0)
})

test('a sell worth more than 10 SOL or less than 0.001 SOL is refused', async () => {
  for (const out of ['10000000001', '999999']) {
    const { client, calls } = jupiter({ out })
    const res = await setup({ jupiter: client }).request(`/pay/swap?side=sell&mint=${JUP}&amount=5`, post())
    expect(res.status).toBe(400)
    expect(calls).toHaveLength(1)
    expect((await setup({ jupiter: client }).request(`/pay/quote?side=sell&mint=${JUP}&amount=5`)).status).toBe(400)
  }
})

test('a swap with a second signer or another fee payer is never passed on', async () => {
  for (const tx of [unsignedTx(ACCOUNT, OTHER), unsignedTx(OTHER), unsignedTx(ACCOUNT, OTHER, 0), 'not base64 at all'])
    expect(signsAlone(tx, ACCOUNT)).toBe(false)
  expect(signsAlone(unsignedTx(ACCOUNT), ACCOUNT)).toBe(true)
  expect(signsAlone(unsignedTx(ACCOUNT, undefined, 0), ACCOUNT)).toBe(true)
  const { client } = jupiter({
    swap: Response.json({ swapTransaction: unsignedTx(ACCOUNT, OTHER), lastValidBlockHeight: 300 }),
  })
  const res = await setup({ jupiter: client }).request(`/pay/swap?side=buy&mint=${JUP}&amount=100000000`, post())
  expect(res.status).toBe(502)
})

test('Jupiter failures: no route and a failed simulation are 400, an outage or a timeout is 502', async () => {
  const cases: [{ quote?: Answer; swap?: Answer }, number][] = [
    [{ quote: Response.json({ errorCode: 'NO_ROUTES_FOUND' }, { status: 400 }) }, 400],
    [{ swap: Response.json({ swapTransaction: 'x', simulationError: { error: 'insufficient' } }) }, 400],
    [{ quote: new Response('{}', { status: 500 }) }, 502],
    [{ quote: Response.json({ inputMint: SOL_MINT, outputMint: JUP, inAmount: '1', outAmount: '5' }) }, 502],
    [{ quote: () => Promise.reject(new DOMException('timed out', 'TimeoutError')) }, 502],
    [{ swap: Response.json({}) }, 502],
    [{ swap: Response.json({ swapTransaction: unsignedTx(ACCOUNT), lastValidBlockHeight: '300' }) }, 502],
  ]
  for (const [answers, status] of cases) {
    const { client } = jupiter(answers)
    const res = await setup({ jupiter: client }).request(`/pay/swap?side=buy&mint=${JUP}&amount=100000000`, post())
    expect(res.status).toBe(status)
    expect((await res.json()).error).toBe(status === 400 ? 'bad_request' : 'upstream_error')
  }
})

test('the quote answers amounts and the impact in percent, cached for 5 seconds', async () => {
  let clock = 0
  const { client, calls } = jupiter({ out: '128900000', impact: '0.025' })
  const deps = makeDeps({ now: () => clock })
  const app = createApp({ ...deps, pay: { ...deps.pay, jupiter: client } })
  const path = `/pay/quote?side=buy&mint=${JUP}&amount=136000000`
  expect(await (await app.request(path)).json()).toEqual({
    inAmount: '136000000',
    outAmount: '128900000',
    priceImpactPct: 2.5,
  })
  await app.request(path)
  expect(calls).toHaveLength(1)
  clock = 5_000
  await app.request(path)
  expect(calls).toHaveLength(2)
})

test('the wallet read answers balances as strings and the SOL price', async () => {
  const res = await setup({}, true).request(`/pay/wallet?account=${ACCOUNT}&mint=${JUP}`)
  expect(await res.json()).toEqual({ lamports: '840000000', amount: '24800000', decimals: 6, solUsd: 200 })
  expect((await setup().request(`/pay/wallet?account=nope&mint=${JUP}`)).status).toBe(400)
  expect((await setup().request(`/pay/wallet?account=${ACCOUNT}&mint=${USDC}`)).status).toBe(400)
  const failing = setup({
    wallet: async () => {
      throw new Error('rpc down')
    },
  })
  expect((await failing.request(`/pay/wallet?account=${ACCOUNT}&mint=${JUP}`)).status).toBe(502)
})

test('the Jupiter routes allow 15 calls a minute per client; the wallet read is not one of them', async () => {
  const app = setup({}, true)
  const from = (ip: string) => ({ headers: { 'x-forwarded-for': ip } })
  for (let i = 0; i < 15; i++) expect((await app.request('/pay/quote', from('2.2.2.2'))).status).toBe(400)
  expect((await app.request('/pay/quote', from('2.2.2.2'))).status).toBe(429)
  expect((await app.request(`/pay/wallet?account=${ACCOUNT}&mint=${JUP}`, from('2.2.2.2'))).status).toBe(200)
  expect((await app.request('/pay/quote', from('3.3.3.3'))).status).toBe(400)
})

const BUY = { side: 'buy', mint: JUP, amount: '100000000' }

test('/pay/tx needs a session and builds nothing without one', async () => {
  const { client, calls } = jupiter()
  const { tx } = await signedIn({ jupiter: client })
  for (const auth of ['', 'Bearer nope']) expect((await tx(BUY, auth)).status).toBe(401)
  expect(calls).toHaveLength(0)
})

test('/pay/tx swaps for the session address, ignoring any account in the body, as v0 with its block height', async () => {
  const { client, calls } = jupiter({ out: '30000000', impact: '0.012' })
  const { tx } = await signedIn({ jupiter: client })
  const res = await tx({ ...BUY, account: OTHER })
  expect(res.status).toBe(200)
  const body = await res.json()
  expect(body).toEqual({
    transaction: unsignedTx(ACCOUNT, undefined, 0),
    lastValidBlockHeight: '300',
    inAmount: '100000000',
    outAmount: '30000000',
    priceImpactPct: 1.2,
  })
  expect(signsAlone(body.transaction, ACCOUNT)).toBe(true)
  const [quote, swap] = calls
  expect(quote!.url.searchParams.has('asLegacyTransaction')).toBe(false)
  expect(JSON.parse(String(swap!.init?.body))).toMatchObject({ userPublicKey: ACCOUNT, asLegacyTransaction: false })
})

test('/pay/tx holds the same checks as /pay/swap: input, SOL bounds, impact, sole signer', async () => {
  const { client, calls } = jupiter()
  const { tx } = await signedIn({ jupiter: client })
  for (const body of [
    { ...BUY, side: 'hold' },
    { ...BUY, mint: SOL_MINT },
    { ...BUY, mint: USDC },
    { ...BUY, amount: '999999' },
    { ...BUY, amount: '10000000001' },
    { ...BUY, amount: 100000000 },
    {},
    'text',
  ])
    expect((await tx(body)).status).toBe(400)
  expect(calls).toHaveLength(0)

  for (const out of ['10000000001', '999999']) {
    const sell = await signedIn({ jupiter: jupiter({ out }).client })
    expect((await sell.tx({ side: 'sell', mint: JUP, amount: '5' })).status).toBe(400)
  }
  const impact = await signedIn({ jupiter: jupiter({ impact: '0.051' }).client })
  expect(await (await impact.tx(BUY)).json()).toEqual({
    error: 'bad_request',
    message: 'Price impact is too high for this amount. Try less.',
  })
  const cosigned = await signedIn({
    jupiter: jupiter({
      swap: Response.json({ swapTransaction: unsignedTx(ACCOUNT, OTHER, 0), lastValidBlockHeight: 300 }),
    }).client,
  })
  expect((await cosigned.tx(BUY)).status).toBe(502)
})

test('the live estimate quotes the v0 route the app signs', async () => {
  const { client, calls } = jupiter()
  await setup({ jupiter: client }).request(`/pay/quote?side=buy&mint=${JUP}&amount=100000000`)
  expect(calls[0]!.url.searchParams.has('asLegacyTransaction')).toBe(false)
})
