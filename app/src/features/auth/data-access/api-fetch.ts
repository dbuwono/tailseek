import type { ApiErrorCode } from '@tailseek/sdk'

const DEV_API_URL = 'http://10.0.2.2:8787'

/** The backend URL: a release build must set an https `EXPO_PUBLIC_API_URL`. 10.0.2.2 is the host as the Android emulator sees it. */
export function resolveApiUrl(url: string | undefined, dev: boolean): string {
  const resolved = url || (dev ? DEV_API_URL : '')
  if (!resolved) throw new Error('EXPO_PUBLIC_API_URL is not set for this release build.')
  if (!dev && !resolved.startsWith('https://')) throw new Error('EXPO_PUBLIC_API_URL must be https in a release build.')
  return resolved
}

/** Node (unit tests) has no __DEV__; treat it as dev. */
export const API_URL = resolveApiUrl(process.env.EXPO_PUBLIC_API_URL, typeof __DEV__ === 'undefined' || __DEV__)

/** Every code the server can answer with, as a runtime set. */
const API_ERROR_CODES: Record<ApiErrorCode, true> = {
  bad_radius: true,
  bad_description: true,
  bad_request: true,
  bad_signature: true,
  coarse_location: true,
  forbidden: true,
  internal: true,
  mocked_location: true,
  nonce_expired: true,
  nonce_used: true,
  not_found: true,
  not_in_network: true,
  not_verified: true,
  outside_radius: true,
  payload_too_large: true,
  rate_limited: true,
  room_closed: true,
  session_expired: true,
  too_many_waves: true,
  tx_not_found: true,
  tx_used: true,
  unauthorized: true,
  upstream_error: true,
  wave_expired: true,
  wrong_signer: true,
}

const isApiErrorCode = (value: string | undefined): value is ApiErrorCode =>
  value !== undefined && Object.hasOwn(API_ERROR_CODES, value)

/** `network`: the server could not be reached at all. Every other code comes from the server. */
export class ApiError extends Error {
  readonly code: ApiErrorCode | 'network'
  /** The seconds to wait, when a `rate_limited` answer says. */
  readonly retryAfter?: number

  constructor(code: ApiErrorCode | 'network', message: string, retryAfter?: number) {
    super(message)
    this.code = code
    this.retryAfter = retryAfter
  }
}

/** A request that has not answered by then is dropped as a network error, so no screen waits on it forever. */
export const API_TIMEOUT_MS = 20_000

/** Calls the backend: JSON in, JSON out. A body makes it a POST unless `method` says otherwise. */
export async function apiFetch<T>(
  path: string,
  { body, method, token }: { body?: unknown; method?: string; token?: string | null } = {},
): Promise<T> {
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), API_TIMEOUT_MS)
  let res: Response
  let data: unknown
  try {
    res = await fetch(`${API_URL}${path}`, {
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      signal: abort.signal,
    })
    data = await res.json().catch(() => null)
  } catch {
    throw new ApiError('network', "Can't reach the server. Check your connection.")
  } finally {
    clearTimeout(timer)
  }
  if (!res.ok) {
    const { error, message, retryAfter } = errorBody(data)
    throw new ApiError(
      isApiErrorCode(error) ? error : 'internal',
      message ?? `The server answered ${res.status}.`,
      retryAfter,
    )
  }
  return data as T
}

/** The `{ error, message, retryAfter }` of a failed response; anything of another shape is nothing. */
function errorBody(data: unknown): { error?: string; message?: string; retryAfter?: number } {
  if (!data || typeof data !== 'object') return {}
  const { error, message, retryAfter } = data as Record<string, unknown>
  return {
    error: typeof error === 'string' ? error : undefined,
    message: typeof message === 'string' ? message : undefined,
    retryAfter: typeof retryAfter === 'number' && retryAfter > 0 ? retryAfter : undefined,
  }
}

/** The `code` of an error that carries one (an `ApiError`, or anything shaped like it). */
export function errorCode(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | null | undefined)?.code
  return typeof code === 'string' ? code : undefined
}
