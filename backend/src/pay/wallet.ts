import { address, createSolanaRpc } from '@solana/kit'

type Rpc = ReturnType<typeof createSolanaRpc>

export type TradeWallet = { lamports: bigint; amount: bigint; decimals: number }
export type WalletReader = (owner: string, mint: string) => Promise<TradeWallet>

const TIMEOUT_MS = 5_000

/**
 * The SOL balance of `owner`, its balance of `mint` over every token account (Token and Token-2022), and the mint's
 * decimals, on mainnet. The three reads run together and stop after 5 s; a failure throws.
 */
export function createWalletReader(rpc: Rpc): WalletReader {
  return async (owner, mint) => {
    const abortSignal = AbortSignal.timeout(TIMEOUT_MS)
    const [balance, accounts, supply] = await Promise.all([
      rpc.getBalance(address(owner)).send({ abortSignal }),
      rpc
        .getTokenAccountsByOwner(address(owner), { mint: address(mint) }, { encoding: 'jsonParsed' })
        .send({ abortSignal }),
      rpc.getTokenSupply(address(mint)).send({ abortSignal }),
    ])
    const amount = accounts.value.reduce(
      (sum, { account }) => sum + BigInt(account.data.parsed.info.tokenAmount.amount),
      0n,
    )
    return { lamports: balance.value, amount, decimals: supply.value.decimals }
  }
}
