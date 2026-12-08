/**
 * Default avatar: a pixel fox made from a wallet address, so every user has a face without uploading one. The same
 * address always gives the same fox on the app and the backend. Pure TypeScript (no crypto module), so it runs in
 * React Native, Bun and Node alike. The app renders the string with react-native-svg's SvgXml.
 */

export const FOX_FURS = [
  { name: 'orange', fur: '#F28C28', shade: '#C4621A' },
  { name: 'red', fur: '#E0452B', shade: '#A82E1A' },
  { name: 'arctic', fur: '#F2F2F2', shade: '#BFC7D1' },
  { name: 'silver', fur: '#9AA8BA', shade: '#5E6B7D' },
  { name: 'shadow', fur: '#3A3A48', shade: '#22222C' },
  { name: 'gold', fur: '#FFC94A', shade: '#C98A1A' },
  { name: 'violet', fur: '#B58CFF', shade: '#7A55C9' },
  { name: 'teal', fur: '#5EE0D0', shade: '#2FA89A' },
] as const

export const FOX_EYES = ['plain', 'shades', 'laser', 'sleepy', 'star'] as const
export const FOX_HATS = ['none', 'cap', 'beanie', 'crown', 'headband'] as const

export type FoxTraits = {
  fur: (typeof FOX_FURS)[number]['name']
  background: string
  eyes: (typeof FOX_EYES)[number]
  hat: (typeof FOX_HATS)[number]
  hatColor: string
  innerEar: string
  muzzle: string
  blush: boolean
}

// Twelve backgrounds x ear, muzzle and blush keep twins rare: about 1 in 60 rooms of 40 people.
const BACKGROUNDS = [
  '#10224A',
  '#1B4A58',
  '#3A1030',
  '#2A2410',
  '#22104A',
  '#0B3A2A',
  '#4A1A10',
  '#173A6E',
  '#2E2E3A',
  '#3A2A10',
  '#10343A',
  '#301A3A',
]
const INNER_EARS = ['#FF9AB8', '#FFE7A8', '#14213D', '#C3A6FF']
const MUZZLES = ['#FFF6E5', '#FFFFFF', '#DCE3EC']
const HAT_COLORS = ['#F07D6B', '#6CCB6F', '#86BFF0', '#F7A24B', '#C3A6FF']
// Weighted so most foxes look plain and the rare traits stay fun.
const EYE_ROLL: FoxTraits['eyes'][] = ['plain', 'plain', 'plain', 'plain', 'shades', 'laser', 'sleepy', 'star']
const HAT_ROLL: FoxTraits['hat'][] = ['none', 'none', 'none', 'cap', 'beanie', 'crown', 'headband']

// K ink, O fur, D shade, W muzzle, P inner ear. The head sits at x + 1, y + 3 on the 16 x 16 grid.
const HEAD = [
  '.K..........K.',
  'KOK........KOK',
  'KOPK......KPOK',
  'KOOOKKKKKKOOOK',
  'KOOOOOOOOOOOOK',
  'KOOOOOOOOOOOOK',
  'KDOOOOOOOOOODK',
  'KWWOOOOOOOOWWK',
  '.KWWWOOOOWWWK.',
  '..KWWWKKWWWK..',
  '...KWWWWWWK...',
  '....KKKKKK....',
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

export function foxTraits(seed: string): FoxTraits {
  const [a, b, c, d, e, f, g, h] = bytes(seed, 8)
  return {
    fur: FOX_FURS[a % FOX_FURS.length].name,
    background: BACKGROUNDS[b % BACKGROUNDS.length],
    eyes: EYE_ROLL[c % EYE_ROLL.length],
    hat: HAT_ROLL[d % HAT_ROLL.length],
    hatColor: HAT_COLORS[e % HAT_COLORS.length],
    innerEar: INNER_EARS[f % INNER_EARS.length],
    muzzle: MUZZLES[g % MUZZLES.length],
    blush: h % 2 === 0,
  }
}

export function foxAvatarSvg(seed: string): string {
  const t = foxTraits(seed)
  const fur = FOX_FURS.find((f) => f.name === t.fur)!
  const cells = new Map<string, string>()
  const put = (x: number, y: number, color: string) => cells.set(`${x},${y}`, color)
  const ink = '#14213D'
  const colors: Record<string, string> = { K: ink, O: fur.fur, D: fur.shade, W: t.muzzle, P: t.innerEar }
  HEAD.forEach((row, y) => [...row].forEach((ch, x) => ch !== '.' && put(x + 1, y + 3, colors[ch])))

  if (t.blush) (put(4, 10, '#FF7A9A'), put(11, 10, '#FF7A9A'))

  const eyes = [4, 10]
  if (t.eyes === 'plain' || t.eyes === 'laser') {
    const c = t.eyes === 'plain' ? ink : '#FF3B3B'
    for (const x of eyes)
      for (const [dx, dy] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ])
        put(x + dx, 8 + dy, c)
    for (const x of eyes) put(t.eyes === 'plain' ? x : x + 1, 8, '#FFFFFF')
  } else if (t.eyes === 'shades') {
    for (let x = 3; x <= 12; x++) put(x, 8, ink)
    for (const x of eyes) (put(x, 9, ink), put(x + 1, 9, ink))
    for (const x of eyes) put(x, 8, '#86BFF0')
  } else if (t.eyes === 'sleepy') {
    for (const x of eyes) (put(x, 9, ink), put(x + 1, 9, ink))
  } else {
    for (const x of eyes)
      for (const [dx, dy] of [
        [1, 0],
        [0, 1],
        [1, 1],
        [2, 1],
        [1, 2],
      ])
        if (x + dx < 14) put(x + dx, 8 + dy, '#FFC94A')
  }

  if (t.hat === 'cap') {
    for (let x = 4; x <= 11; x++) (put(x, 4, t.hatColor), put(x, 5, t.hatColor))
    for (let x = 4; x <= 13; x++) put(x, 6, ink)
  } else if (t.hat === 'beanie') {
    for (let y = 3; y <= 5; y++) for (let x = y === 5 ? 4 : 5; x <= (y === 5 ? 11 : 10); x++) put(x, y, t.hatColor)
    put(8, 2, '#FFF6E5')
    for (let x = 4; x <= 11; x++) put(x, 6, ink)
  } else if (t.hat === 'crown') {
    for (let x = 5; x <= 10; x++) put(x, 5, '#FFC94A')
    for (const x of [5, 7, 8, 10]) put(x, 4, '#FFC94A')
    ;(put(5, 3, '#FFC94A'), put(10, 3, '#FFC94A'), put(7, 5, '#F07D6B'), put(8, 5, '#F07D6B'))
  } else if (t.hat === 'headband') {
    for (let x = 2; x <= 13; x++) put(x, 7, t.hatColor)
  }

  let rects = ''
  for (const [key, color] of cells) {
    const [x, y] = key.split(',')
    rects += `<rect x="${x}" y="${y}" width="1" height="1" fill="${color}"/>`
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">` +
    `<rect width="16" height="16" fill="${t.background}"/>${rects}</svg>`
  )
}
