import { raceTimeout } from '../../discover/util/fix-accuracy.ts'

export const walletPath = (availability: string | undefined): 'mwa' | 'seeker' =>
  availability === 'certified' ? 'seeker' : 'mwa'

/** The start probe's upper bound: a native call that never settles must not leave the app blank. */
export const PROBE_TIMEOUT_MS = 3000

export const probeOr = <T>(probe: Promise<T>, fallback: T, ms = PROBE_TIMEOUT_MS): Promise<T> =>
  raceTimeout(probe, ms, () => new Error('Wallet probe timed out.')).catch(() => fallback)
