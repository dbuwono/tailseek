import { address, createSolanaRpc } from '@solana/kit';

import type { WalletRepository } from '@/domain/repositories/wallet-repository';

export function createRpcWalletRepository(rpcUrl: string): WalletRepository {
  const rpc = createSolanaRpc(rpcUrl);

  return {
    getBalance: async (owner) => (await rpc.getBalance(address(owner)).send()).value,
  };
}
