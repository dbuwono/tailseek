import type { StyleSpecification } from '@maplibre/maplibre-gl-style-spec'
import assert from 'node:assert/strict'
import test from 'node:test'

import { PX } from '../../pixel/util/pixel-colors.ts'
import { nightStyle } from './night-style.ts'

const style = {
  layers: [
    { id: 'background', paint: { 'background-color': '#000' }, type: 'background' },
    { id: 'water', paint: { 'fill-color': '#111', 'fill-opacity': 0.5 }, source: 's', type: 'fill' },
    { id: 'road_major', paint: { 'line-color': '#222' }, source: 's', type: 'line' },
    {
      id: 'label_city',
      layout: { 'text-field': '{name}' },
      paint: { 'text-color': '#333' },
      source: 's',
      type: 'symbol',
    },
    { id: 'aeroway', paint: { 'fill-color': '#444' }, source: 's', type: 'fill' },
  ],
  sources: {},
  version: 8,
} as unknown as StyleSpecification

test('background becomes the night colour', () => {
  assert.equal(nightStyle(style).layers[0].paint?.['background-color' as never], PX.night)
})

test('a water fill is recoloured and keeps its other paint', () => {
  const water = nightStyle(style).layers[1].paint as Record<string, unknown>
  assert.equal(water['fill-color'], PX.dusk)
  assert.equal(water['fill-opacity'], 0.5)
})

test('labels get the dim colour and a night halo', () => {
  const label = nightStyle(style).layers[3].paint as Record<string, unknown>
  assert.equal(label['text-color'], PX.dim)
  assert.equal(label['text-halo-color'], PX.night)
})

test('the input is not mutated', () => {
  const before = JSON.stringify(style)
  nightStyle(style)
  assert.equal(JSON.stringify(style), before)
})

test('a layer of an unknown kind is left unchanged', () => {
  assert.deepEqual(nightStyle(style).layers[4], style.layers[4])
})
