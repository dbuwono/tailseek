import { useQuery } from '@tanstack/react-query';

import { container } from '@/core/container';

export function useBalance(address: string | undefined) {
  return useQuery({
    queryKey: ['balance', address],
    queryFn: () => container.wallet.getBalance(address!),
    enabled: !!address,
  });
}
