import type { SolanaClusterId } from '@wallet-ui/react-native-kit'
import { createSolanaDevnet } from '@wallet-ui/react-native-kit'

export const DEFAULT_CLUSTERS = [
  {
    id: 'solana:devnet' as SolanaClusterId,
    label: 'Devnet',
    url: 'https://api.devnet.solana.com',
  },
] as const

const [DEVNET] = DEFAULT_CLUSTERS

/** The one cluster the app talks to. */
export const APP_CLUSTER = createSolanaDevnet({ label: DEVNET.label, url: DEVNET.url })
