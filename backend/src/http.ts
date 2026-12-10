import type { ApiErrorCode } from '@tailseek/sdk'
import type { Context } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'

/** Every error response has the contract shape `{ error, message }`. */
export const fail = (c: Context, status: ContentfulStatusCode, error: ApiErrorCode, message: string) =>
  c.json({ error, message }, status)

/** The answer for a request whose account was deleted while it waited for its body. */
export const gone = (c: Context) => fail(c, 401, 'unauthorized', 'This account is gone. Sign in again.')

const NUL = '\u0000'

/**
 * Reads a JSON body. A body that is not JSON, or that holds a NUL character in a string, gives null, so the route
 * answers 400 and not 500: Postgres text cannot hold U+0000, so such a value would fail in the query.
 */
export async function readJson(c: Context): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = JSON.parse(await c.req.text(), (_key, value: unknown) => {
      if (typeof value === 'string' && value.includes(NUL)) throw new Error('NUL in a string')
      return value
    })
    return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** An ISO 8601 UTC time with milliseconds, from epoch milliseconds or a row `Date`: the one time format of the API. */
export const iso = (at: number | Date) => new Date(at).toISOString()
