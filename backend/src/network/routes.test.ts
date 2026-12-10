import { getAddressDecoder } from '@solana/kit'
import type { NetworkResponse } from '@tailseek/sdk'
import { expect, test } from 'bun:test'

import { createApp } from '../app'
import { createSession } from '../auth/sessions'
import { makeDeps } from '../test-deps'

const START = Date.parse('2026-12-09T10:00:00Z')
const at = (minutes: number) => new Date(START + minutes * 60_000).toISOString()

/** A fresh app. `user` inserts a profile; `shake` inserts a handshake row at `minutes` after the start. */
function setup() {
  const deps = makeDeps({ now: () => START })
  const app = createApp(deps)
  const get = (token: string) =>
    app.request('/me/network', { headers: { authorization: `Bearer ${token}`, 'x-forwarded-for': '2.2.2.2' } })
  const user = (patch: { skrName?: string; verified?: boolean } = {}) => {
    const id = crypto.randomUUID()
    const address: string = getAddressDecoder().decode(crypto.getRandomValues(new Uint8Array(32)))
    deps.db.run('insert into profiles (id, address, sgt_mint, skr_name, created_at) values (?, ?, ?, ?, ?)', [
      id,
      address,
      patch.verified ? `mint-${id}` : null,
      patch.skrName ?? null,
      'now',
    ])
    return { id, address, token: createSession(deps.db, id, START) }
  }
  const room = (name: string) => {
    const id = crypto.randomUUID()
    deps.db.run(
      `insert into rooms (id, host_profile_id, name, radius_m, is_public, created_at, closes_at)
       values (?, 'h', ?, 50, 1, 'now', 'later')`,
      [id, name],
    )
    return id
  }
  const shake = (a: { id: string }, b: { id: string }, roomId: string, minutes: number, status = 'complete') => {
    const id = crypto.randomUUID()
    deps.db.run(
      `insert into handshakes (id, wave_id, room_id, profile_a, profile_b, salt, memo, signature_a, signature_b, status, created_at)
       values (?, ?, ?, ?, ?, 's', 'm', ?, ?, ?, ?)`,
      [id, id, roomId, a.id, b.id, `sig-a-${id}`, `sig-b-${id}`, status, at(minutes)],
    )
    return id
  }
  const block = (blocker: { id: string }, target: { address: string }) =>
    deps.db.run("insert into blocks (blocker_profile_id, blocked_address, created_at) values (?, ?, 'now')", [
      blocker.id,
      target.address,
    ])
  const people = async (token: string) => ((await (await get(token)).json()) as NetworkResponse).people
  return { deps, get, user, room, shake, block, people }
}

test('the network lists a person with every complete handshake, newest first, and the first one as metAt', async () => {
  const t = setup()
  const me = t.user()
  const b = t.user({ skrName: 'bee.skr', verified: true })
  const r1 = t.room('Jakarta')
  const r2 = t.room('Bali')
  const h1 = t.shake(me, b, r1, 5)
  const h2 = t.shake(b, me, r2, 9)
  const sig = (id: string, column: string) =>
    (t.deps.db.query(`select ${column} as s from handshakes where id = ?`).get(id) as { s: string }).s

  expect(await t.people(me.token)).toEqual([
    {
      address: b.address,
      skrName: 'bee.skr',
      verified: true,
      demo: false,
      metAt: at(5),
      handshakes: [
        { roomId: r2, roomName: 'Bali', at: at(9), signature: sig(h2, 'signature_b') },
        { roomId: r1, roomName: 'Jakarta', at: at(5), signature: sig(h1, 'signature_a') },
      ],
    },
  ])
})

test('a waiting handshake does not make a network member', async () => {
  const t = setup()
  const me = t.user()
  const b = t.user()
  t.shake(me, b, t.room('Jakarta'), 1, 'waiting')
  expect(await t.people(me.token)).toEqual([])
})

test('a block in either direction hides the person', async () => {
  const t = setup()
  const me = t.user()
  const blockedByMe = t.user()
  const blocksMe = t.user()
  const friend = t.user()
  const roomId = t.room('Jakarta')
  for (const [i, other] of [blockedByMe, blocksMe, friend].entries()) t.shake(me, other, roomId, i)
  t.block(me, blockedByMe)
  t.block(blocksMe, me)
  expect((await t.people(me.token)).map((p) => p.address)).toEqual([friend.address])
})

test('a deleted other profile is not in the network', async () => {
  const t = setup()
  const me = t.user()
  const gone = t.user()
  const friend = t.user()
  const roomId = t.room('Jakarta')
  t.shake(me, gone, roomId, 1)
  t.shake(me, friend, roomId, 2)
  t.deps.db.run('delete from profiles where id = ?', [gone.id])
  expect((await t.people(me.token)).map((p) => p.address)).toEqual([friend.address])
})

test('people come newest metAt first', async () => {
  const t = setup()
  const me = t.user()
  const [a, b, c] = [t.user(), t.user(), t.user()]
  const roomId = t.room('Jakarta')
  t.shake(me, a, roomId, 1)
  t.shake(me, b, roomId, 3)
  t.shake(c, me, roomId, 2)
  t.shake(me, a, roomId, 10) // a later handshake does not move a: metAt is the first one
  expect((await t.people(me.token)).map((p) => p.address)).toEqual([b.address, c.address, a.address])
})

test('the list stops at 500 people', async () => {
  const t = setup()
  const me = t.user()
  const roomId = t.room('Jakarta')
  for (let i = 0; i < 501; i++) t.shake(me, t.user(), roomId, i)
  const people = await t.people(me.token)
  expect(people).toHaveLength(500)
  expect(people[0]!.metAt).toBe(at(500))
})

test('no session gets 401', async () => {
  const t = setup()
  expect((await t.get('nope')).status).toBe(401)
})
