import type { Lamports } from '@/domain/entities/wallet';

export interface WalletRepository {
  getBalance(address: string): Promise<Lamports>;
}
