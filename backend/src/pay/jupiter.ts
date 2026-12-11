const API = 'https://api.jup.ag/swap/v1'
const TIMEOUT_MS = 8_000
/** Bound slippage so the pool cannot execute far below the accepted quote. */
const SLIPPAGE_BPS = 100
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

export class NoRouteError extends Error {
  override name = 'NoRouteError'
}
/** Exclude the Jupiter credential from error messages because failures reach logs. */
export class JupiterError extends Error {
  override name = 'JupiterError'
}
export class SimulationError extends Error {
  override name = 'SimulationError'
}

export type JupiterSwap = { transaction: string; lastValidBlockHeight: bigint }

export type Jupiter = {
  quote(inputMint: string, outputMint: string, amount: bigint): Promise<JupiterQuote>
  swap(quote: JupiterQuote, account: string): Promise<JupiterSwap>
}

type Fetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>

const DIGITS = /^\d{1,20}$/

/** Use Metis to hand the wallet a complete v0 transaction it can sign and send directly. */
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
      // Treat Jupiter's 400 as an unroutable trade because input was already validated.
      if (res.status === 400) throw new NoRouteError(code)
      throw new JupiterError(`answered ${res.status} ${code}`.trim())
    }
    return json
  }

  return {
    async quote(inputMint, outputMint, amount) {
      const query = new URLSearchParams({
        inputMint,
        outputMint,
        amount: String(amount),
        slippageBps: String(SLIPPAGE_BPS),
        restrictIntermediateTokens: 'true',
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

    async swap(quote, account) {
      const body = await call('/swap', {
        method: 'POST',
        body: JSON.stringify({
          quoteResponse: quote,
          userPublicKey: account,
          wrapAndUnwrapSol: true,
          dynamicComputeUnitLimit: true,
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
