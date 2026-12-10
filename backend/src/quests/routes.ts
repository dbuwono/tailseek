import type { LeaderboardResponse, QuestsResponse } from '@tailseek/sdk'
import { Hono } from 'hono'

import type { Deps } from '../app'
import { requireSession, type AuthEnv } from '../auth/sessions'
import { fail } from '../http'
import { createQuests } from './quests'

/** The room quests of the caller and the room leaderboard (spec 5.11). */
export function questRoutes(deps: Deps) {
  const { db, now } = deps
  const app = new Hono<AuthEnv>()
  const session = requireSession(db, now)
  const quests = createQuests(deps)

  app.get('/rooms/:id/quests', session, async (c) => {
    const roomId = c.req.param('id')
    if ((await db`select 1 from rooms where id = ${roomId}`).length === 0)
      return fail(c, 404, 'not_found', 'No room with this ID.')
    await quests.catchUp(roomId, c.var.profile.id)
    return c.json({ quests: await quests.progress(db, roomId, c.var.profile.id) } satisfies QuestsResponse)
  })

  app.get('/rooms/:id/leaderboard', session, async (c) => {
    const board = await quests.leaderboard(db, c.req.param('id'), c.var.profile.id)
    if (!board) return fail(c, 403, 'forbidden', 'Join the room first.')
    return c.json(board satisfies LeaderboardResponse)
  })

  return app
}
