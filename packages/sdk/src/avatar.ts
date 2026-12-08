/**
 * Default avatar: a pixel big cat (the snow leopard family of the mascot, Tali) made from a wallet address, so every
 * user has a face without uploading one. The same address always gives the same cat on the app and the backend. Pure
 * TypeScript (no crypto module), so it runs in React Native, Bun and Node alike. The app renders the string through
 * expo-image as an SVG data URI in lists, and react-native-svg's SvgXml elsewhere.
 */

export const AVATAR_FURS = [
  { name: 'snow', fur: '#D3D8E6', shade: '#9AA1B8', spot: '#3A3550', muzzle: '#F6F7FB', ear: '#7E6A8E' },
  { name: 'arctic', fur: '#F2F4FA', shade: '#C3C9DA', spot: '#8E95AD', muzzle: '#FFFFFF', ear: '#C9A6C0' },
  { name: 'golden', fur: '#E9A84A', shade: '#B97A2A', spot: '#5A3A1A', muzzle: '#FFF1DC', ear: '#8A4A2A' },
  { name: 'cheetah', fur: '#E8C26A', shade: '#B8923A', spot: '#2A2018', muzzle: '#FFF6E0', ear: '#7A5A3A' },
  { name: 'panther', fur: '#3A3550', shade: '#2A2440', spot: '#22203A', muzzle: '#5A5470', ear: '#5A3A5A' },
  { name: 'smoke', fur: '#9AA1B8', shade: '#6E7590', spot: '#2A2840', muzzle: '#D3D8E6', ear: '#5A4A6E' },
  { name: 'rose', fur: '#E7A6C0', shade: '#B8708E', spot: '#6A2A4A', muzzle: '#FFE8F0', ear: '#9A4A6A' },
  { name: 'frost', fur: '#9FD7F5', shade: '#6AA6CF', spot: '#1F3A6A', muzzle: '#E8F6FF', ear: '#4A6A9A' },
] as const

export const AVATAR_EYES = ['mint', 'gold', 'ice', 'amber', 'magenta', 'shades', 'laser', 'sleepy'] as const
export const AVATAR_HATS = ['none', 'cap', 'beanie', 'crown', 'headband', 'headphones'] as const

export type AvatarTraits = {
  fur: (typeof AVATAR_FURS)[number]['name']
  background: string
  eyes: (typeof AVATAR_EYES)[number]
  hat: (typeof AVATAR_HATS)[number]
  hatColor: string
  /** Which of the ten spot slots carry a spot (mirrored on both cheeks). */
  spots: number[]
}

const EYE_COLORS: Record<string, string> = {
  mint: '#9FFFE0',
  gold: '#FFC94A',
  ice: '#8FD3FF',
  amber: '#FFB25B',
  magenta: '#FF4F8B',
}
// Weighted so most cats have plain coloured eyes and the rare traits stay fun.
const EYE_ROLL: AvatarTraits['eyes'][] = [
  'mint',
  'mint',
  'mint',
  'mint',
  'gold',
  'gold',
  'gold',
  'ice',
  'ice',
  'amber',
  'amber',
  'magenta',
  'shades',
  'laser',
  'sleepy',
]
const HAT_ROLL: AvatarTraits['hat'][] = [
  'none',
  'none',
  'none',
  'none',
  'none',
  'none',
  'none',
  'cap',
  'beanie',
  'crown',
  'headband',
  'headphones',
]
const HAT_COLORS = ['#FF7A2F', '#FF4F8B', '#8A2BE2', '#7CFF8A', '#FFC27A', '#2A1547']
const BACKGROUNDS = [
  '#2A0F4A',
  '#3A1645',
  '#1B2A4A',
  '#0E3A3A',
  '#4A1A2A',
  '#2A2A10',
  '#1B0D33',
  '#3A2A10',
  '#0B2A1B',
  '#4A2A5A',
  '#1A1A3A',
  '#3A0F2A',
]

// K outline, H fur, I inner ear, W muzzle, N nose. 16 x 16, symmetric.
const HEAD = [
  '................',
  '..KKK......KKK..',
  '.KHIHK....KHIHK.',
  '.KHHHHKKKKHHHHK.',
  'KHHHHHHHHHHHHHHK',
  'KHHHHHHHHHHHHHHK',
  'KHHHHHHHHHHHHHHK',
  'KHHHHHHHHHHHHHHK',
  'KHHHHHHHHHHHHHHK',
  'KHHHHHWWWWHHHHHK',
  'KHHHHWWNNWWHHHHK',
  '.KHHWWWWWWWWHHK.',
  '.KHWWWKWWKWWWHK.',
  '..KKWWWKKWWWKK..',
  '....KKKKKKKK....',
  '................',
]
// Left-cheek and forehead cells a spot may land on; each is mirrored to the right.
const SPOT_SLOTS: [number, number][] = [
  [3, 4],
  [5, 4],
  [7, 4],
  [2, 6],
  [4, 5],
  [6, 5],
  [2, 9],
  [3, 10],
  [2, 11],
  [4, 3],
]

/** Pseudo-random bytes from the seed: FNV-1a, then mulberry32. */
function bytes(seed: string, n: number): number[] {
  let h = 0x811c9dc5
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 0x01000193)
  const out: number[] = []
  for (let i = 0; i < n; i++) {
    h = (h + 0x6d2b79f5) | 0
    let t = Math.imul(h ^ (h >>> 15), 1 | h)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    out.push(((t ^ (t >>> 14)) >>> 0) & 0xff)
  }
  return out
}

export function avatarTraits(seed: string): AvatarTraits {
  const [a, b, c, d, e, s1, s2] = bytes(seed, 7)
  const spotBits = s1 | (s2 << 8)
  return {
    fur: AVATAR_FURS[a % AVATAR_FURS.length].name,
    eyes: EYE_ROLL[b % EYE_ROLL.length],
    hat: HAT_ROLL[c % HAT_ROLL.length],
    hatColor: HAT_COLORS[d % HAT_COLORS.length],
    background: BACKGROUNDS[e % BACKGROUNDS.length],
    spots: SPOT_SLOTS.map((_, i) => i).filter((i) => (spotBits >> i) & 1),
  }
}

export function avatarSvg(seed: string): string {
  const t = avatarTraits(seed)
  const fur = AVATAR_FURS.find((f) => f.name === t.fur)!
  const g = HEAD.map((row) => [...row])
  const set = (x: number, y: number, c: string) => {
    if (x >= 0 && x < 16 && y >= 0 && y < 16) g[y][x] = c
  }

  for (const i of t.spots) {
    const [x, y] = SPOT_SLOTS[i]
    for (const xx of [x, 15 - x]) if (g[y][xx] === 'H') g[y][xx] = 'S'
  }

  const eyeCells: [number, number][] = [
    [4, 7],
    [5, 7],
    [4, 8],
    [5, 8],
    [10, 7],
    [11, 7],
    [10, 8],
    [11, 8],
  ]
  if (t.eyes === 'shades') {
    for (let x = 2; x <= 13; x++) set(x, 7, 'K')
    for (const x of [2, 3, 6, 7, 8, 9, 12, 13]) set(x, 8, 'K')
    for (const [x, y] of eyeCells) set(x, y, 'G')
  } else if (t.eyes === 'sleepy') {
    for (const [x, y] of eyeCells) set(x, y, 'K')
  } else {
    for (const [x, y] of eyeCells) set(x, y, 'E')
    ;(set(5, 8, 'P'), set(10, 8, 'P'), set(4, 7, 'h'), set(11, 7, 'h'))
    for (const x of [3, 4, 11, 12]) set(x, 6, 'K')
    ;(set(5, 9, 'K'), set(10, 9, 'K'), set(4, 10, 'K'), set(11, 10, 'K'))
    if (t.eyes === 'laser') {
      for (let x = 0; x < 16; x++) if ('HS.'.includes(g[7][x])) set(x, 7, 'L')
      for (const [x, y] of eyeCells) set(x, y, 'L')
    }
  }

  if (t.hat === 'cap') {
    for (let x = 3; x <= 12; x++) (set(x, 3, 'C'), set(x, 4, 'C'))
    for (let x = 1; x <= 12; x++) set(x, 5, 'c')
  } else if (t.hat === 'beanie') {
    for (const [y, a, b] of [
      [1, 5, 10],
      [2, 4, 11],
      [3, 3, 12],
      [4, 3, 12],
    ])
      for (let x = a; x <= b; x++) set(x, y, 'C')
    ;(set(7, 0, 'W'), set(8, 0, 'W'))
  } else if (t.hat === 'crown') {
    for (let x = 4; x <= 11; x++) set(x, 3, 'Y')
    for (const x of [4, 7, 8, 11]) set(x, 2, 'Y')
    ;(set(7, 3, 'R'), set(8, 3, 'R'))
  } else if (t.hat === 'headband') {
    for (let x = 1; x <= 14; x++) set(x, 5, 'C')
  } else if (t.hat === 'headphones') {
    for (let x = 4; x <= 11; x++) set(x, 1, 'c')
    for (const y of [2, 3]) (set(3, y, 'c'), set(12, y, 'c'))
    for (const y of [8, 9, 10]) (set(0, y, 'c'), set(15, y, 'c'))
    ;(set(0, 9, 'M'), set(15, 9, 'M'))
  }

  // a shaded right edge for a little volume
  for (let y = 0; y < 16; y++) for (let x = 9; x < 15; x++) if (g[y][x] === 'H' && g[y][x + 1] === 'K') g[y][x] = 'D'

  const colors: Record<string, string> = {
    K: '#1B0A2E',
    H: fur.fur,
    D: fur.shade,
    S: fur.spot,
    W: fur.muzzle,
    I: fur.ear,
    N: '#C77D93',
    E: EYE_COLORS[t.eyes] ?? '#9FFFE0',
    P: '#1B0A2E',
    h: '#FFFFFF',
    G: '#8FD3FF',
    L: '#FF3B3B',
    C: t.hatColor,
    c: '#1B0A2E',
    Y: '#FFC94A',
    R: '#FF4F8B',
    M: '#9FFFE0',
  }
  // one path per colour keeps the string short
  const paths = new Map<string, string>()
  g.forEach((row, y) =>
    row.forEach((ch, x) => {
      if (colors[ch]) paths.set(ch, (paths.get(ch) ?? '') + `M${x} ${y}h1v1h-1z`)
    }),
  )
  let body = ''
  for (const [ch, d] of paths) body += `<path d="${d}" fill="${colors[ch]}"/>`
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">` +
    `<rect width="16" height="16" fill="${t.background}"/>${body}</svg>`
  )
}
