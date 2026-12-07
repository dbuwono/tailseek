const CLUSTERS = {
  devnet: { id: 'solana:devnet', url: 'https://api.devnet.solana.com' },
  mainnet: { id: 'solana:mainnet', url: 'https://api.mainnet-beta.solana.com' },
} as const;

export type ClusterName = keyof typeof CLUSTERS;
export type Cluster = { id: (typeof CLUSTERS)[ClusterName]['id']; url: string };

export function resolveCluster(name: string | undefined, rpcUrl?: string): Cluster {
  if (name !== 'devnet' && name !== 'mainnet') {
    throw new Error(`EXPO_PUBLIC_CLUSTER must be devnet or mainnet, got "${name ?? ''}". Copy .env.example to .env.`);
  }
  return { id: CLUSTERS[name].id, url: rpcUrl?.trim() || CLUSTERS[name].url };
}

export const cluster = resolveCluster(process.env.EXPO_PUBLIC_CLUSTER, process.env.EXPO_PUBLIC_RPC_URL);
