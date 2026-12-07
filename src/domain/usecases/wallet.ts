import type { WalletRepository } from '@/domain/repositories/wallet-repository';

export function makeWalletUseCases(repository: WalletRepository) {
  return {
    getBalance: (address: string) => repository.getBalance(address),
  };
}
