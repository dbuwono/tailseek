import { expect, test } from 'bun:test'

import { createApp } from '../app'
import { testDb } from '../test-db'
import { makeDeps } from '../test-deps'

const makeApp = () => createApp(makeDeps({ now: () => 0 }))
const ROOM = 'a'.repeat(32)
const OTHER = 'b'.repeat(32)

test('assetlinks names the app and its release certificate', async () => {
  const response = await makeApp().request('/.well-known/assetlinks.json')
  expect(response.status).toBe(200)
  expect(response.headers.get('content-type')).toStartWith('application/json')
  expect(await response.json()).toEqual([
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: 'io.monklabs.tailseek',
        sha256_cert_fingerprints: [
          '4C:7F:7D:D2:77:FD:C2:1D:51:9B:D4:88:17:BE:3D:65:0D:75:D1:F6:A7:43:3C:7B:82:14:23:65:41:CA:D5:E8',
        ],
      },
    },
  ])
})

test('a room link page opens the app, falls back to the APK, and is locked down', async () => {
  const response = await makeApp().request(`/r/${ROOM}`)
  expect(response.status).toBe(200)
  const html = await response.text()
  expect(html).toContain(
    `href="intent://r/${ROOM}#Intent;scheme=tailseek;package=io.monklabs.tailseek;S.browser_fallback_url=https%3A%2F%2Fgithub.com%2FMonk-Factory%2Ftailseek%2Freleases%2Flatest%2Fdownload%2Ftailseek.apk;end"`,
  )
  expect(html).toContain('href="https://github.com/Monk-Factory/tailseek/releases/latest/download/tailseek.apk"')
  expect(response.headers.get('content-security-policy')).toStartWith(
    "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'",
  )
  expect(response.headers.get('x-robots-tag')).toBe('noindex')
  expect(response.headers.get('referrer-policy')).toBe('no-referrer')
})

test('the page is the same for a live room and an unknown one, so it tells nothing about the room', async () => {
  const { db } = testDb
  await db`insert into profiles (id, address, created_at) values ('host', 'host', 'now')`
  await db`
    insert into rooms (id, host_profile_id, name, lat, lng, radius_m, is_public, created_at, closes_at)
    values (${ROOM}, 'host', 'Secret supper', 0, 0, 100, false, 'now', now() + interval '1 hour')`
  const app = makeApp()
  const live = await (await app.request(`/r/${ROOM}`)).text()
  const unknown = await (await app.request(`/r/${OTHER}`)).text()
  expect(live).not.toContain('Secret supper')
  expect(live.replaceAll(ROOM, 'ID')).toBe(unknown.replaceAll(OTHER, 'ID'))
})

test('an id that is not a room id gets a 404 page that does not echo it', async () => {
  for (const id of ['short', 'A'.repeat(32), `${'a'.repeat(31)}"`, '%3Cscript%3E']) {
    const response = await makeApp().request(`/r/${id}`)
    expect(response.status).toBe(404)
    expect(response.headers.get('content-type')).toStartWith('text/html')
    const html = await response.text()
    expect(html).not.toContain(decodeURIComponent(id))
    expect(html).not.toContain('intent://')
  }
})
