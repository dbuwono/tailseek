/** The room id in a `<base>/r/<id>` link, or null when the link is not a room on this backend. */
export function parseRoomUrl(url: string, base: string): string | null {
  try {
    const u = new URL(url)
    if (u.origin !== new URL(base).origin) return null
    return /^\/r\/([A-Za-z0-9_-]+)\/?$/.exec(u.pathname)?.[1] ?? null
  } catch {
    return null
  }
}
