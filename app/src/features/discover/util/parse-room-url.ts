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

/** The id in a link that opened the app: the https room link, or `tailseek://r/<id>` from that link's web page. */
export function parseRoomLink(url: string, base: string): string | null {
  return /^tailseek:\/\/r\/([A-Za-z0-9_-]+)\/?$/.exec(url)?.[1] ?? parseRoomUrl(url, base)
}

/** Every room id the server makes is 16 random bytes in hex. */
export const isRoomId = (id: string) => /^[0-9a-f]{32}$/.test(id)
