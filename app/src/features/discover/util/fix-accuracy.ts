/** The accuracy used when the device reports none: the worst case, so "inside" is judged the same everywhere. */
export const UNKNOWN_ACCURACY_M = 9999

export const fixAccuracy = (accuracy: number | null | undefined) => accuracy ?? UNKNOWN_ACCURACY_M

/** Settles with `work`, or rejects with `onTimeout()` after `ms`. The timer is always cleared. */
export async function raceTimeout<T>(work: Promise<T>, ms: number, onTimeout: () => Error): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(onTimeout()), ms)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}
