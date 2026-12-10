import { raceTimeout } from '../../discover/util/fix-accuracy.ts'

/**
 * Which wallet stack the app uses, picked once on start: Seeker Connect only when the device's own certified wallet
 * answers (`walletAvailability()` is `'certified'`); any other answer, or a failed probe (`undefined`, e.g. a build
 * without the native module), keeps Mobile Wallet Adapter.
 */
export const walletPath = (availability: string | undefined): 'mwa' | 'seeker' =>
  availability === 'certified' ? 'seeker' : 'mwa'

/** The start probe's upper bound: a native call that never settles must not leave the app blank. */
export const PROBE_TIMEOUT_MS = 3000

/** `probe`'s value, or `fallback` when it fails or takes longer than `ms`. */
export const probeOr = <T>(probe: Promise<T>, fallback: T, ms = PROBE_TIMEOUT_MS): Promise<T> =>
  raceTimeout(probe, ms, () => new Error('Wallet probe timed out.')).catch(() => fallback)
