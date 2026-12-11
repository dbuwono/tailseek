import type { Context } from 'hono'
import { BlockList, isIP } from 'node:net'

const MINUTE_MS = 60_000

// https://www.cloudflare.com/ips/ : only a request from these carries a CF-Connecting-IP that Cloudflare wrote.
const CLOUDFLARE = new BlockList()
for (const range of [
  '173.245.48.0/20',
  '103.21.244.0/22',
  '103.22.200.0/22',
  '103.31.4.0/22',
  '141.101.64.0/18',
  '108.162.192.0/18',
  '190.93.240.0/20',
  '188.114.96.0/20',
  '197.234.240.0/22',
  '198.41.128.0/17',
  '162.158.0.0/15',
  '104.16.0.0/13',
  '104.24.0.0/14',
  '172.64.0.0/13',
  '131.0.72.0/22',
  '2400:cb00::/32',
  '2606:4700::/32',
  '2803:f800::/32',
  '2405:b500::/32',
  '2405:8100::/32',
  '2a06:98c0::/29',
  '2c0f:f248::/32',
]) {
  const [net = '', bits] = range.split('/')
  CLOUDFLARE.addSubnet(net, Number(bits), isIP(net) === 6 ? 'ipv6' : 'ipv4')
}

const family = (ip: string) => (isIP(ip) === 6 ? 'ipv6' : 'ipv4')

/** The /64 of an IPv6 address, since one line holds a whole /64 and could rotate through it to dodge a limit. */
function v6Net(ip: string): string {
  const [head = '', tail = ''] = ip.split('::')
  const left = head ? head.split(':') : []
  const right = tail ? tail.split(':') : []
  const groups = ip.includes('::')
    ? [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right]
    : left
  return `${groups
    .slice(0, 4)
    .map((group) => parseInt(group, 16).toString(16))
    .join(':')}::/64`
}

/** Behind Cloudflare the last hop is an edge shared by a whole city, so CF-Connecting-IP names the client there. */
export function clientIp(c: Context): string {
  const server = c.env as { requestIP?: (request: Request) => { address: string } | null } | undefined
  const peer =
    c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim() || server?.requestIP?.(c.req.raw)?.address || ''
  const forwarded = c.req.header('cf-connecting-ip')?.trim() ?? ''
  const ip = isIP(peer) && isIP(forwarded) && CLOUDFLARE.check(peer, family(peer)) ? forwarded : peer
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1]
  if (mapped) return mapped
  return isIP(ip) === 6 ? v6Net(ip) : ip || 'unknown'
}

/** One window for all keys, so the Map empties each window; a client can pass twice the limit across an edge. */
export function createRateLimiter(now: () => number, limit: number, windowMs = MINUTE_MS) {
  let windowStart = now()
  let counts = new Map<string, number>()
  return (key: string): boolean => {
    if (now() - windowStart >= windowMs) {
      windowStart = now()
      counts = new Map()
    }
    const count = (counts.get(key) ?? 0) + 1
    counts.set(key, count)
    return count <= limit
  }
}
