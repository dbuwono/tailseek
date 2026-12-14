import { Hono } from 'hono'

const file = (path: string) => Bun.file(new URL(path, import.meta.url))

// The wallet shows this domain and icon when the app asks it to sign; the root is also the download page.
const PAGE = await file('./index.html').text()

// An allowlist, so no request path ever reaches the file system.
const ASSETS: Record<string, string> = {
  'icon.png': 'image/png',
  'og.png': 'image/png',
  'l/wave.jpg': 'image/jpeg',
  'l/meet.jpg': 'image/jpeg',
  'l/met.jpg': 'image/jpeg',
  'l/seeker-logo.svg': 'image/svg+xml',
  'l/coingecko-lockup.svg': 'image/svg+xml',
}

export function siteRoutes() {
  const app = new Hono()
  app.get('/', (c) => c.html(PAGE))
  for (const [path, type] of Object.entries(ASSETS))
    app.get(`/${path}`, (c) =>
      c.body(file(`./${path}`).stream(), 200, { 'Cache-Control': 'public, max-age=86400', 'Content-Type': type }),
    )
  return app
}
