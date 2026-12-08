import type { ApiErrorCode } from '@tailseek/sdk'

/** Node (unit tests) has no __DEV__; treat it as dev. */
function isDev() {
  return typeof __DEV__ === 'undefined' || __DEV__
}

/** The backend; a release build must set EXPO_PUBLIC_API_URL (https). 10.0.2.2 is the host machine as seen from the Android emulator. */
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? (isDev() ? 'http://10.0.2.2:8787' : '')
if (!API_URL) throw new Error('EXPO_PUBLIC_API_URL is not set for this release build.')

/** `network`: the server could not be reached at all. Every other code comes from the server. */
export class ApiError extends Error {
  readonly code: ApiErrorCode | 'network'

  constructor(code: ApiErrorCode | 'network', message: string) {
    super(message)
    this.code = code
  }
}

/** Calls the backend: JSON in, JSON out. A body makes it a POST unless `method` says otherwise. */
export async function apiFetch<T>(
  path: string,
  { body, method, token }: { body?: unknown; method?: string; token?: string } = {},
): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API_URL}${path}`, {
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      method: method ?? (body === undefined ? 'GET' : 'POST'),
    })
  } catch {
    throw new ApiError('network', "Can't reach the server. Check your connection.")
  }
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new ApiError(data?.error ?? 'internal', data?.message ?? `The server answered ${res.status}.`)
  return data as T
}
