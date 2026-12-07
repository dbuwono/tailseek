import { MobileWalletProvider } from '@wallet-ui/react-native-kit';
import type { ReactNode } from 'react';

import { cluster } from '@/core/cluster';

const identity = { name: 'Tailseek' };

export function WalletProvider({ children }: { children: ReactNode }) {
  return (
    <MobileWalletProvider cluster={cluster} identity={identity}>
      {children}
    </MobileWalletProvider>
  );
}
