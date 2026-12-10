/**
 * Which wallet stack the app uses, picked once on start: Seeker Connect only when the device's own certified wallet
 * answers (`walletAvailability()` is `'certified'`); any other answer, or a failed probe (`undefined`, e.g. a build
 * without the native module), keeps Mobile Wallet Adapter.
 */
export const walletPath = (availability: string | undefined): 'mwa' | 'seeker' =>
  availability === 'certified' ? 'seeker' : 'mwa'
