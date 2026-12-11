const API = 'https://api.jup.ag/swap/v1'
const TIMEOUT_MS = 8_000
/** 1 %: a swap that moves further between quote and signature fails and costs only the network fee. */
const SLIPPAGE_BPS = 100
/** At most 0.001 SOL of priority fee, at Jupiter's `high` level. */
const MAX_PRIORITY_LAMPORTS = 1_000_000

/** A Jupiter quote, kept whole: the swap call takes it back as is. */
export type JupiterQuote = {
  inputMint: string
  outputMint: string
  inAmount: string
  outAmount: string
  priceImpactPct: string
  [key: string]: unknown
}

/** Jupiter cannot trade the pair and amount: the caller's input, not an outage. */
export class NoRouteError extends Error {
  override name = 'NoRouteError'
}
/** Jupiter did not answer, timed out, or answered something unexpected. The message never holds the key. */
export class JupiterError extends Error {
  override name = 'JupiterError'
}
/** Jupiter's simulation of the swap failed for this account, most often a balance too low. */
export class SimulationError extends Error {
  override name = 'SimulationError'
}

/** The unsigned swap, base64, and the last block height its blockhash lands by. */
export type JupiterSwap = { transaction: string; lastValidBlockHeight: bigint }

/**
 * `legacy` asks for a legacy transaction and a route that fits one: the Solana Pay reference wallet code cannot
 * rebuild a v0 message with lookup tables. A quote and its swap must agree on it.
 */
export type Jupiter = {
  quote(inputMint: string, outputMint: string, amount: bigint, legacy: boolean): Promise<JupiterQuote>
  /** The unsigned swap for `account`. */
  swap(quote: JupiterQuote, account: string, legacy: boolean): Promise<JupiterSwap>
}

type Fetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>

const DIGITS = /^\d{1,20}$/

/**
 * The Metis Swap API (`/swap/v1`): it answers a whole unsigned transaction, which a Solana Pay wallet signs and sends
 * itself. Swap V2's `/order` lands only through Jupiter's `/execute`, and `/build` answers loose instructions.
 */
export function createJupiter({ apiKey, fetch = globalThis.fetch }: { apiKey: string | null; fetch?: Fetch }): Jupiter {
  async function call(path: string, init: RequestInit = {}): Promise<Record<string, unknown>> {
    let res: Response
    let body: unknown
    try {
      res = await fetch(`${API}${path}`, {
        ...init,
        headers: {
          ...(init.body ? { 'content-type': 'application/json' } : {}),
          ...(apiKey && { 'x-api-key': apiKey }),
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      body = await res.json().catch(() => null)
    } catch (error) {
      throw new JupiterError(`no answer: ${error instanceof Error ? error.name : 'unknown'}`)
    }
    const json = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
    if (!res.ok) {
      const code = typeof json.errorCode === 'string' ? json.errorCode : ''
      // the input is validated before the call, so a 400 means Jupiter cannot trade it (NO_ROUTES_FOUND and kin)
      if (res.status === 400) throw new NoRouteError(code)
      throw new JupiterError(`answered ${res.status} ${code}`.trim())
    }
    return json
  }

  return {
    async quote(inputMint, outputMint, amount, legacy) {
      const query = new URLSearchParams({
        inputMint,
        outputMint,
        amount: String(amount),
        slippageBps: String(SLIPPAGE_BPS),
        restrictIntermediateTokens: 'true',
        ...(legacy && { asLegacyTransaction: 'true' }),
      })
      const quote = await call(`/quote?${query}`)
      const { inAmount, outAmount, priceImpactPct } = quote
      if (
        quote.inputMint !== inputMint ||
        quote.outputMint !== outputMint ||
        inAmount !== String(amount) ||
        typeof outAmount !== 'string' ||
        !DIGITS.test(outAmount) ||
        !Number.isFinite(Number(priceImpactPct))
      )
        throw new JupiterError('a quote of another shape')
      return quote as JupiterQuote
    },

    async swap(quote, account, legacy) {
      const body = await call('/swap', {
        method: 'POST',
        body: JSON.stringify({
          quoteResponse: quote,
          userPublicKey: account,
          wrapAndUnwrapSol: true,
          dynamicComputeUnitLimit: true,
          asLegacyTransaction: legacy,
          prioritizationFeeLamports: {
            priorityLevelWithMaxLamports: { priorityLevel: 'high', maxLamports: MAX_PRIORITY_LAMPORTS },
          },
        }),
      })
      if (body.simulationError) throw new SimulationError('the swap simulation failed')
      const { swapTransaction, lastValidBlockHeight } = body
      if (typeof swapTransaction !== 'string') throw new JupiterError('a swap without a transaction')
      if (!Number.isSafeInteger(lastValidBlockHeight) || (lastValidBlockHeight as number) <= 0)
        throw new JupiterError('a swap without a block height')
      return { transaction: swapTransaction, lastValidBlockHeight: BigInt(lastValidBlockHeight as number) }
    },
  }
}
