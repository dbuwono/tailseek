import { cluster } from '@/core/cluster';
import { createRpcWalletRepository } from '@/data/repositories/rpc-wallet-repository';
import { makeWalletUseCases } from '@/domain/usecases/wallet';

export const container = {
  wallet: makeWalletUseCases(createRpcWalletRepository(cluster.url)),
};
