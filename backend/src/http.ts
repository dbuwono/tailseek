import type { ApiErrorCode } from '@tailseek/sdk'
import type { Context } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'

export const fail = (c: Context, status: ContentfulStatusCode, error: ApiErrorCode, message: string) =>
  c.json({ error, message }, status)

export const gone = (c: Context) => fail(c, 401, 'unauthorized', 'This account is gone. Sign in again.')

const NUL = '\u0000'

/** Reject NUL bytes before querying because PostgreSQL text cannot store them. */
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

export const iso = (at: number | Date) => new Date(at).toISOString()
