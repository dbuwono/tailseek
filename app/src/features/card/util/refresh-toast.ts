import { errorCode } from '../../auth/data-access/api-fetch.ts'

/** The toast after a failed wallet refresh: the wait of a 429, else a short failure line. */
export function refreshToast(error: unknown): string {
  if (errorCode(error) !== 'rate_limited') return "Couldn't refresh."
  const seconds = (error as { retryAfter?: unknown }).retryAfter
  return typeof seconds === 'number' ? `Try again in ${seconds} s` : 'Try again in a minute'
}
