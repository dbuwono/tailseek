import type { QuestsResponse } from '@tailseek/sdk'
import { Hono } from 'hono'

import type { Deps } from '../app'
import { requireSession, type AuthEnv } from '../auth/sessions'
import { fail } from '../http'
import { createQuests } from './quests'

/** The room quests of the caller (spec 5.11). */
export function questRoutes(deps: Deps) {
  const { db, now } = deps
  const app = new Hono<AuthEnv>()
  const session = requireSession(db, now)
  const quests = createQuests(deps)

  app.get('/rooms/:id/quests', session, (c) => {
    const roomId = c.req.param('id')
    if (!db.query('select 1 from rooms where id = ?').get(roomId))
      return fail(c, 404, 'not_found', 'No room with this ID.')
    return c.json({ quests: quests.progress(roomId, c.var.profile.id) } satisfies QuestsResponse)
  })

  return app
}
