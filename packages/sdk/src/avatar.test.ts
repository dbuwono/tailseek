import assert from 'node:assert/strict'
import test from 'node:test'

import { AVATAR_EYES, AVATAR_FURS, AVATAR_HATS, avatarSvg, avatarTraits } from './avatar.ts'

const wallets = Array.from({ length: 400 }, (_, i) => `Wallet${i}xKp3fQa${i * 7919}`)

test('the same address always gives the same cat', () => {
  assert.deepEqual(avatarTraits('7xKp3fQa'), avatarTraits('7xKp3fQa'))
  assert.equal(avatarSvg('7xKp3fQa'), avatarSvg('7xKp3fQa'))
})

test('different addresses give different cats', () => {
  const svgs = new Set(wallets.map(avatarSvg))
  assert.ok(svgs.size >= 395, `only ${svgs.size} distinct cats in 400`)
})

test('every trait value shows up across many wallets', () => {
  const traits = wallets.map(avatarTraits)
  for (const fur of AVATAR_FURS)
    assert.ok(
      traits.some((t) => t.fur === fur.name),
      fur.name,
    )
  for (const eyes of AVATAR_EYES)
    assert.ok(
      traits.some((t) => t.eyes === eyes),
      eyes,
    )
  for (const hat of AVATAR_HATS)
    assert.ok(
      traits.some((t) => t.hat === hat),
      hat,
    )
})

test('plain coloured eyes and no hat are the most common', () => {
  const traits = wallets.map(avatarTraits)
  const share = (pred: (t: ReturnType<typeof avatarTraits>) => boolean) => traits.filter(pred).length / traits.length
  assert.ok(share((t) => !['shades', 'laser', 'sleepy'].includes(t.eyes)) > 0.7)
  assert.ok(share((t) => t.hat === 'none') > 0.45)
})

test('the svg is a square 16 x 16 pixel grid', () => {
  const svg = avatarSvg('rara.skr')
  assert.match(svg, /^<svg [^>]*viewBox="0 0 16 16"/)
  assert.match(svg, /shape-rendering="crispEdges"/)
  for (const m of svg.matchAll(/M(-?\d+) (-?\d+)h1v1h-1z/g)) {
    assert.ok(+m[1] >= 0 && +m[1] < 16 && +m[2] >= 0 && +m[2] < 16, `cell out of the grid: ${m[0]}`)
  }
})
