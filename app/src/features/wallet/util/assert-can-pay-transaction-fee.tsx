import type { Lamports } from '@solana/kit'

/** The wallet cannot pay the fee; `code` lets callers match it without importing this file. */
export class InsufficientSolError extends Error {
  readonly code = 'insufficient_sol'

  constructor() {
    super('Not enough SOL to pay transaction fees on this cluster.')
  }
}

export function assertCanPayTransactionFee({ balance, fee }: { balance: Lamports; fee: Lamports | null }) {
  if (fee === null) {
    throw new Error('Unable to estimate the transaction fee. Try again with a fresh blockhash.')
  }
  if (balance < fee) {
    throw new InsufficientSolError()
  }
}
