import assert from 'node:assert/strict'
import test from 'node:test'

import {
  AVATAR_ACCESSORIES,
  AVATAR_DEGEN_EYES,
  AVATAR_DEGEN_MOUTHS,
  AVATAR_DEMO_HUE,
  AVATAR_EYES,
  AVATAR_HUES,
  AVATAR_MOUTHS,
  AVATAR_PART_FILLS,
  AVATAR_SPOTS,
  avatarLook,
} from './avatar-look.ts'
import {
  POSTER_CAST,
  POSTER_MOTIFS,
  POSTER_PAD,
  POSTER_WAYS,
  posterFontSize,
  posterLines,
  posterLook,
  posterWordEm,
} from './poster-look.ts'
import { TS } from './ts-colors.ts'
import { tsHash } from './ts-hash.ts'

const ids = Array.from({ length: 500 }, (_, i) => `So1anaAddre55${i * 7919}`)
const many = Array.from({ length: 2000 }, (_, i) => `So1anaAddre55${i * 7919}`)

test('hash: stable, unsigned, 32 bit', () => {
  assert.equal(tsHash(''), 0x811c9dc5)
  assert.equal(tsHash('a'), 0xe40c292c)
  for (const id of ids) assert.ok(Number.isInteger(tsHash(id)) && tsHash(id) >= 0 && tsHash(id) <= 0xffffffff)
})

test('avatar look: the same address gives the same marble, from the palette', () => {
  for (const id of ids) {
    const look = avatarLook(id)
    assert.deepEqual(avatarLook(id), look)
    assert.ok(AVATAR_HUES.some((hue) => hue.from === look.from && hue.to === look.to && hue.glow === look.glow))
    assert.ok(AVATAR_SPOTS.some((s) => s.spot === look.spot && s.tone === look.tone))
  }
})

test('avatar look: every hue and every layout is reachable', () => {
  assert.equal(new Set(ids.map((id) => avatarLook(id).from)).size, AVATAR_HUES.length)
  assert.equal(new Set(ids.map((id) => avatarLook(id).spot)).size, AVATAR_SPOTS.length)
})

test('avatar look: every part is reachable, classic and degen, and a demo person keeps the face of the address', () => {
  const faces = many.map((id) => avatarLook(id).face)
  assert.deepEqual(new Set(faces.map((f) => f.eyes)), new Set([...AVATAR_EYES, ...AVATAR_DEGEN_EYES]))
  assert.deepEqual(new Set(faces.map((f) => f.mouth)), new Set([...AVATAR_MOUTHS, ...AVATAR_DEGEN_MOUTHS]))
  assert.deepEqual(new Set(faces.map((f) => f.accessory)), new Set([...AVATAR_ACCESSORIES, null]))
  assert.equal(new Set(faces.map((f) => f.cheeks)).size, 2)
  for (const id of ids.slice(0, 20)) assert.deepEqual(avatarLook(id, true).face, avatarLook(id).face)
})

test('avatar look: every address gets a degen part, the same one each time', () => {
  const eyes: readonly string[] = AVATAR_DEGEN_EYES
  const mouths: readonly string[] = AVATAR_DEGEN_MOUTHS
  for (const id of many) {
    const { face } = avatarLook(id)
    assert.ok(eyes.includes(face.eyes) || mouths.includes(face.mouth), id)
    assert.deepEqual(avatarLook(id).face, face)
  }
})

test('avatar look: a cap on about 3 in 16 and a party hat on about 1 in 16, on every hue', () => {
  const count = (kind: string) => many.filter((id) => avatarLook(id).face.accessory === kind).length / many.length
  assert.ok(Math.abs(count('cap') - 3 / 16) < 0.03, `cap ${count('cap')}`)
  assert.ok(Math.abs(count('party') - 1 / 16) < 0.02, `party ${count('party')}`)
  const hatted = many.map((id) => avatarLook(id)).filter((look) => look.face.accessory === 'party')
  assert.equal(new Set(hatted.map((look) => look.from)).size, AVATAR_HUES.length)
})

test('avatar look: grey is for demo people only', () => {
  assert.ok(!AVATAR_HUES.map((hue): string => hue.from).includes(AVATAR_DEMO_HUE.from))
  for (const id of ids) {
    const look = avatarLook(id, true)
    assert.equal(look.from, AVATAR_DEMO_HUE.from)
    assert.equal(look.to, AVATAR_DEMO_HUE.to)
    assert.equal(look.glow, AVATAR_DEMO_HUE.glow)
    assert.equal(look.spot, avatarLook(id).spot)
    assert.notEqual(avatarLook(id).from, AVATAR_DEMO_HUE.from)
  }
})

test('poster look: the same room gives the same poster, from the palette', () => {
  for (const id of ids) {
    const look = posterLook(id)
    assert.deepEqual(posterLook(id), look)
    assert.ok(POSTER_WAYS.some((w) => w.bg === look.bg && w.ink === look.ink && w.mark === look.mark))
    assert.ok(POSTER_MOTIFS.includes(look.motif))
  }
  assert.equal(new Set(ids.map((id) => posterLook(id).bg)).size, POSTER_WAYS.length)
  assert.equal(new Set(ids.map((id) => posterLook(id).motif)).size, POSTER_MOTIFS.length)
})

test('poster look: a cast room has its own poster, by name in any case, whatever the ID', () => {
  const jakarta = { bg: '#2B1463', ink: '#FFFFFF', mark: '#19D3A2', motif: 'circle' }
  for (const id of ids.slice(0, 20)) {
    assert.deepEqual(posterLook(id, 'Solana Jakarta: SCBD'), jakarta)
    assert.deepEqual(posterLook(id, '  SOLANA JAKARTA'), jakarta)
  }
  assert.deepEqual(posterLook('x', 'Superteam ID Demo Day'), {
    bg: '#FFD60A',
    ink: '#0A0B0D',
    mark: '#0A0B0D',
    motif: 'stripes',
  })
  assert.deepEqual(posterLook('x', 'seeker night senopati'), {
    bg: '#0A0B0D',
    ink: '#FFFFFF',
    mark: '#5FE0C2',
    motif: 'arcs',
  })
  assert.deepEqual(posterLook('x', 'Jakarta Solana'), posterLook('x'))
})

test('poster look: no hashed ground repeats a cast ground', () => {
  const cast: string[] = POSTER_CAST.map((c) => c.bg)
  assert.ok(!POSTER_WAYS.some((w) => cast.includes(w.bg)))
})

test('poster lines: the short name, one word a line', () => {
  assert.deepEqual(posterLines('Solana Jakarta: SCBD'), ['Solana', 'Jakarta'])
  assert.deepEqual(posterLines('Superteam ID Demo Day'), ['Superteam', 'ID', 'Demo'])
  assert.deepEqual(posterLines('Seeker Night - Senopati'), ['Seeker', 'Night'])
  assert.deepEqual(posterLines('  '), [])
  assert.deepEqual(posterLines('DEMO · DeFi Night Market'), ['DeFi', 'Night', 'Market'])
})

test('poster look: eight grounds, and eight sample rooms land on at least six of them', () => {
  assert.equal(new Set(POSTER_WAYS.map((w) => w.bg)).size, 8)
  const rooms = [
    'DeFi Coffee',
    'Memecoin Meetup Blok M',
    'Superteam Kuningan',
    'Validators PIK',
    'Builders Brunch',
    'NFT Night Kemang',
    'Jupiter Catdet',
    'Bonk Bandung',
  ]
  assert.ok(new Set(rooms.map((room) => posterLook(room).bg)).size >= 6)
})

test('poster text: the size steps down until the widest word fits, and never grows past a quarter', () => {
  for (const size of [64, 72, 88, 350]) {
    const inner = size * (1 - 2 * POSTER_PAD)
    for (const name of ['Memecoin Meetup Blok M', 'Superteam Kuningan', 'Solana Jakarta: SCBD', 'WWWWWWWWWWWW mm']) {
      const lines = posterLines(name)
      const fontSize = posterFontSize(lines, size)
      assert.ok(lines.length <= 3)
      assert.ok(fontSize <= size * 0.24)
      for (const line of lines) assert.ok(fontSize === 6 || fontSize * posterWordEm(line) <= inner, `${line} @${size}`)
    }
  }
  assert.equal(posterFontSize(['ID'], 88), 21)
  // the lines never reach the motif in the top half, however short the words
  assert.ok(3 * posterFontSize(['ID', 'ID', 'ID'], 88) <= 88 * 0.39)
  assert.ok(2 * posterFontSize(['Hacker', 'House'], 88) <= 88 * 0.39)
  assert.ok(posterFontSize(['Memecoin'], 88) < posterFontSize(['Blok'], 88))
})

test('avatar look: ten hues, with no orange next to coral and amber', () => {
  assert.equal(AVATAR_HUES.length, 10)
  assert.ok(!AVATAR_HUES.map((hue): string => hue.from).includes('#D9480F'))
})

/** The hue of a `#RRGGBB` colour in degrees. */
function hue(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  const max = Math.max(r, g, b)
  const d = max - Math.min(r, g, b)
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return (h * 60 + 360) % 360
}

test('jade is the accent only: no avatar hue, face fill or poster ground is within 25° of it', () => {
  const jade = hue(TS.accent)
  assert.equal(Math.round(jade), 169)
  const faces = Object.values(AVATAR_PART_FILLS)
  for (const c of [...AVATAR_HUES.flatMap((h) => [h.from, h.to]), ...POSTER_WAYS.map((w) => w.bg), ...faces]) {
    const d = Math.abs(hue(c) - jade)
    assert.ok(Math.min(d, 360 - d) >= 25, c)
  }
})
