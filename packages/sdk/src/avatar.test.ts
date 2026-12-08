import assert from 'node:assert/strict'
import test from 'node:test'

import { FOX_EYES, FOX_FURS, FOX_HATS, foxAvatarSvg, foxTraits } from './avatar.ts'

const wallets = Array.from({ length: 400 }, (_, i) => `Wallet${i}xKp3fQa${i * 7919}`)

test('the same address always gives the same fox', () => {
  assert.deepEqual(foxTraits('7xKp3fQa'), foxTraits('7xKp3fQa'))
  assert.equal(foxAvatarSvg('7xKp3fQa'), foxAvatarSvg('7xKp3fQa'))
})

test('different addresses give different foxes', () => {
  const svgs = new Set(wallets.map(foxAvatarSvg))
  assert.ok(svgs.size >= 395, `only ${svgs.size} distinct foxes in 400`)
})

test('every trait value shows up across many wallets', () => {
  const traits = wallets.map(foxTraits)
  for (const fur of FOX_FURS)
    assert.ok(
      traits.some((t) => t.fur === fur.name),
      fur.name,
    )
  for (const eyes of FOX_EYES)
    assert.ok(
      traits.some((t) => t.eyes === eyes),
      eyes,
    )
  for (const hat of FOX_HATS)
    assert.ok(
      traits.some((t) => t.hat === hat),
      hat,
    )
})

test('plain eyes and no hat are the most common', () => {
  const traits = wallets.map(foxTraits)
  const share = (pred: (t: ReturnType<typeof foxTraits>) => boolean) => traits.filter(pred).length / traits.length
  assert.ok(share((t) => t.eyes === 'plain') > 0.35)
  assert.ok(share((t) => t.hat === 'none') > 0.3)
})

test('the svg is a square 16 x 16 pixel grid', () => {
  const svg = foxAvatarSvg('rara.skr')
  assert.match(svg, /^<svg [^>]*viewBox="0 0 16 16"/)
  assert.match(svg, /shape-rendering="crispEdges"/)
  for (const m of svg.matchAll(/<rect x="(-?\d+)" y="(-?\d+)"/g)) {
    assert.ok(+m[1] >= 0 && +m[1] < 16 && +m[2] >= 0 && +m[2] < 16, `rect out of the grid: ${m[0]}`)
  }
})
