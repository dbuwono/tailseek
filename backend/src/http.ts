import type { ApiErrorCode } from '@tailseek/sdk'
import type { Context } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'

/** Every error response has the contract shape `{ error, message }`. */
export const fail = (c: Context, status: ContentfulStatusCode, error: ApiErrorCode, message: string) =>
  c.json({ error, message }, status)

/** The answer for a request whose account was deleted while it waited for its body. */
export const gone = (c: Context) => fail(c, 401, 'unauthorized', 'This account is gone. Sign in again.')

/** Reads a JSON body. A body that is not JSON gives null, so the route answers 400 and not 500. */
export async function readJson(c: Context): Promise<Record<string, unknown> | null> {
  try {
    const body = await c.req.json()
    return body && typeof body === 'object' && !Array.isArray(body) ? body : null
  } catch {
    return null
  }
}

export const iso = (ms: number) => new Date(ms).toISOString()

/**
 * A timer callback that never throws: a failure is logged by its kind only, so no user data reaches the log, and a
 * timer cannot stop the server.
 */
export const guarded = (label: string, run: () => void) => () => {
  try {
    run()
  } catch (error) {
    console.error(`${label} failed: ${error instanceof Error ? error.name : 'unknown'}`)
  }
}
