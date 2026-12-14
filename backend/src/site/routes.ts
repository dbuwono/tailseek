import { Hono } from 'hono'

const ICON = Bun.file(new URL('./icon.png', import.meta.url))

// The wallet shows this domain and icon when the app asks it to sign, so the root is a small page about the app.
const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Tailseek</title>
<link rel="icon" href="/icon.png">
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #F6F7F6; color: #0A0B0D;
    font: 16px/1.5 system-ui, -apple-system, sans-serif; text-align: center; }
  img { width: 96px; height: 96px; border-radius: 22px; }
  h1 { margin: 20px 0 4px; font-size: 32px; letter-spacing: -0.03em; }
  p { margin: 0; color: #59625E; }
  a { display: inline-block; margin-top: 24px; padding: 12px 22px; border-radius: 999px; background: #0A0B0D; color: #fff;
    font-weight: 600; text-decoration: none; }
</style>
</head>
<body>
<main>
  <img src="/icon.png" alt="">
  <h1>Tailseek</h1>
  <p>Find your people, IRL. A Solana Seeker app.</p>
  <a href="https://github.com/dbuwono/tailseek/releases/latest">Download for Android</a>
</main>
</body>
</html>`

export function siteRoutes() {
  const app = new Hono()
  app.get('/', (c) => c.html(PAGE))
  app.get('/icon.png', (c) =>
    c.body(ICON.stream(), 200, { 'Cache-Control': 'public, max-age=86400', 'Content-Type': 'image/png' }),
  )
  return app
}
