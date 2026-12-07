const LAMPORTS_PER_SOL = 1_000_000_000n;
const SHOWN_DECIMALS = 4;

export function formatSol(lamports: bigint): string {
  const whole = lamports / LAMPORTS_PER_SOL;
  const fraction = (lamports % LAMPORTS_PER_SOL).toString().padStart(9, '0').slice(0, SHOWN_DECIMALS);
  const kept = fraction.replace(/0+$/, '');

  return `${kept ? `${whole}.${kept}` : whole} SOL`;
}

export function shortAddress(address: string): string {
  return address.length <= 10 ? address : `${address.slice(0, 4)}…${address.slice(-4)}`;
}
