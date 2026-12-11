import { getPrimarySkrDomain, getSkrDomains } from '@solana-mobile/skr-domain'
import { getSeekerGenesisTokens } from '@solana-mobile/skr-genesis-token'
import { address, createSolanaRpc } from '@solana/kit'

export type Identity = { sgtMint: string | null | undefined; skrName: string | null | undefined }
export type Chain = { readIdentity(owner: string): Promise<Identity> }

type Rpc = ReturnType<typeof createSolanaRpc>
type Reads = {
  genesisTokens: typeof getSeekerGenesisTokens
  primarySkrDomain: typeof getPrimarySkrDomain
  skrDomains: typeof getSkrDomains
}

const TIMEOUT_MS = 5_000

export function describe(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown'
  const context = (error as { context?: { __code?: number; statusCode?: number } }).context
  return [error.name, context?.__code, context?.statusCode].filter((part) => part !== undefined).join(' ')
}

function settled<T>(result: PromiseSettledResult<T>, what: string): T | undefined {
  if (result.status === 'fulfilled') return result.value
  console.error(`${what} read failed: ${describe(result.reason)}`)
  return undefined
}

export function createChain(
  rpc: Rpc,
  reads: Reads = {
    genesisTokens: getSeekerGenesisTokens,
    primarySkrDomain: getPrimarySkrDomain,
    skrDomains: getSkrDomains,
  },
): Chain {
  return {
    async readIdentity(owner) {
      const wallet = address(owner)
      const abortSignal = AbortSignal.timeout(TIMEOUT_MS)
      const [tokens, skrName] = await Promise.allSettled([
        reads.genesisTokens(rpc, wallet, { abortSignal }),
        (async () =>
          (await reads.primarySkrDomain(rpc, wallet, { abortSignal })) ??
          (await reads.skrDomains(rpc, wallet, { abortSignal }))[0] ??
          null)(),
      ])
      const sgt = settled(tokens, 'Genesis Token')
      return { sgtMint: sgt === undefined ? undefined : (sgt[0]?.mint ?? null), skrName: settled(skrName, '.skr name') }
    },
  }
}
