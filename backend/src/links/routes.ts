import { Hono } from 'hono'

const PACKAGE = 'io.monklabs.tailseek'
/** The release upload key's public certificate (CN=Tailseek). */
const CERT_SHA256 = '4C:7F:7D:D2:77:FD:C2:1D:51:9B:D4:88:17:BE:3D:65:0D:75:D1:F6:A7:43:3C:7B:82:14:23:65:41:CA:D5:E8'
const APK_URL = 'https://github.com/Monk-Factory/tailseek/releases/latest/download/tailseek.apk'
/** The shape of every room id the server makes (16 random bytes as hex); checked before it is echoed into the page. */
const ROOM_ID = /^[0-9a-f]{32}$/

const ASSET_LINKS = [
  {
    relation: ['delegate_permission/common.handle_all_urls'],
    target: { namespace: 'android_app', package_name: PACKAGE, sha256_cert_fingerprints: [CERT_SHA256] },
  },
]

const PAGE_HEADERS = {
  'Cache-Control': 'public, max-age=300',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; frame-ancestors 'none'",
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex',
}

const page = (title: string, text: string, actions = '') => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light">
<meta name="theme-color" content="#F6F7F6">
<title>${title} · Tailseek</title>
<link rel="icon" href="/icon.png">
<style>
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; min-height: 100dvh; display: flex; background: #F6F7F6; color: #0A0B0D;
    font: 16px/1.5 Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    -webkit-font-smoothing: antialiased; -webkit-tap-highlight-color: transparent; }
  main { width: 100%; max-width: 400px; margin: auto; padding: 32px 20px calc(32px + env(safe-area-inset-bottom));
    text-align: center; animation: rise .5s cubic-bezier(.2, .8, .2, 1) both; }
  img { width: 88px; height: 88px; border-radius: 22px; box-shadow: 0 1px 2px rgba(10,11,13,.04), 0 8px 24px rgba(10,11,13,.1); }
  h1 { margin: 24px 0 8px; font-size: 28px; line-height: 34px; font-weight: 700; letter-spacing: -0.02em; }
  p { margin: 0; color: #59625E; }
  nav { display: grid; gap: 10px; margin-top: 32px; }
  a { display: flex; align-items: center; justify-content: center; height: 52px; border-radius: 26px;
    font-weight: 600; text-decoration: none; transition: transform .15s ease, opacity .15s ease; }
  a:active { transform: scale(.97); opacity: .85; }
  a:focus-visible { outline: 3px solid #0B7A65; outline-offset: 3px; }
  .primary { background: #0A0B0D; color: #FFFFFF; }
  .secondary { background: #EDF0EE; color: #0A0B0D; }
  small { display: block; margin-top: 20px; font-size: 13px; color: #88918D; }
  @keyframes rise { from { opacity: 0; transform: translateY(12px); } }
  @media (prefers-reduced-motion: reduce) { main { animation: none; } a { transition: none; } }
</style>
</head>
<body>
<main>
  <img src="/icon.png" alt="Tailseek">
  <h1>${title}</h1>
  <p>${text}</p>
  ${actions}
</main>
</body>
</html>`

/** Opens the app; Chrome falls back to the APK download when it is not installed. */
const openUrl = (id: string) =>
  `intent://r/${id}#Intent;scheme=tailseek;package=${PACKAGE};S.browser_fallback_url=${encodeURIComponent(APK_URL)};end`

/**
 * The public side of a room link: the App Links statement, and the page a camera scan opens when the app does not.
 * The page never reads the database, so it says nothing about whether a room exists: a private room's link is its key.
 */
export function linkRoutes() {
  const app = new Hono()
  app.get('/.well-known/assetlinks.json', (c) => c.json(ASSET_LINKS, 200, { 'Cache-Control': 'public, max-age=3600' }))
  app.get('/r/:id', (c) => {
    const id = c.req.param('id')
    if (!ROOM_ID.test(id)) return c.html(page('Link not valid', 'Ask the host to share it again.'), 404, PAGE_HEADERS)
    const actions = `<nav>
    <a class="primary" href="${openUrl(id)}">Open in Tailseek</a>
    <a class="secondary" href="${APK_URL}">Get the app</a>
  </nav>
  <small>Android app for the Solana Seeker.</small>`
    return c.html(
      page("You're invited to a room", 'Open it in Tailseek. You join from inside the circle.', actions),
      200,
      PAGE_HEADERS,
    )
  })
  return app
}
