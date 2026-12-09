import type { ApiErrorCode } from '@tailseek/sdk'

const DEV_API_URL = 'http://10.0.2.2:8787'

/** The backend URL: a release build must set an https `EXPO_PUBLIC_API_URL`. 10.0.2.2 is the host as the Android emulator sees it. */
export function resolveApiUrl(url: string | undefined, dev: boolean): string {
  const resolved = url ?? (dev ? DEV_API_URL : '')
  if (!resolved) throw new Error('EXPO_PUBLIC_API_URL is not set for this release build.')
  if (!dev && !resolved.startsWith('https://')) throw new Error('EXPO_PUBLIC_API_URL must be https in a release build.')
  return resolved
}

/** Node (unit tests) has no __DEV__; treat it as dev. */
export const API_URL = resolveApiUrl(process.env.EXPO_PUBLIC_API_URL, typeof __DEV__ === 'undefined' || __DEV__)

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
  const data: unknown = await res.json().catch(() => null)
  if (!res.ok) {
    const { error, message } = errorBody(data)
    throw new ApiError(
      (error as ApiErrorCode | undefined) ?? 'internal',
      message ?? `The server answered ${res.status}.`,
    )
  }
  return data as T
}

/** The `{ error, message }` of a failed response; anything of another shape is nothing. */
function errorBody(data: unknown): { error?: string; message?: string } {
  if (!data || typeof data !== 'object') return {}
  const { error, message } = data as Record<string, unknown>
  return {
    error: typeof error === 'string' ? error : undefined,
    message: typeof message === 'string' ? message : undefined,
  }
}

/** The `code` of an error that carries one (an `ApiError`, or anything shaped like it). */
export function errorCode(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | null | undefined)?.code
  return typeof code === 'string' ? code : undefined
}
