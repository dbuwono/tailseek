import type { StyleSpecification } from '@maplibre/maplibre-react-native'
import assert from 'node:assert/strict'
import test from 'node:test'

import { lightStyle, MAP } from './light-style.ts'

const style = {
  layers: [
    { id: 'background', paint: { 'background-color': '#000' }, type: 'background' },
    { id: 'water', paint: { 'fill-color': '#111', 'fill-opacity': 0.5 }, source: 's', type: 'fill' },
    { id: 'highway_major_inner', paint: { 'line-color': '#222' }, source: 's', type: 'line' },
    {
      id: 'label_city',
      layout: { 'text-field': '{name}' },
      paint: { 'text-color': '#333' },
      source: 's',
      type: 'symbol',
    },
    { id: 'aeroway-area', paint: { 'fill-color': '#444' }, source: 's', type: 'fill' },
    { id: 'highway_major_casing', paint: { 'line-color': '#555' }, source: 's', type: 'line' },
    { id: 'highway_minor', paint: { 'line-color': '#666' }, source: 's', type: 'line' },
    { id: 'park', paint: { 'fill-color': '#777' }, source: 's', type: 'fill' },
    { id: 'landcover_ice_shelf', paint: { 'fill-color': '#888' }, source: 's', type: 'fill' },
  ],
  sources: {},
  version: 8,
} as unknown as StyleSpecification

const paint = (i: number) => lightStyle(style).layers[i].paint as Record<string, unknown>

test('background becomes the pale ground', () => {
  assert.equal(paint(0)['background-color'], MAP.ground)
})

test('a water fill is recoloured and keeps its other paint', () => {
  assert.equal(paint(1)['fill-color'], MAP.water)
  assert.equal(paint(1)['fill-opacity'], 0.5)
})

test('a main road is white, its casing and a minor road are soft grey', () => {
  assert.equal(paint(2)['line-color'], MAP.road)
  assert.equal(paint(5)['line-color'], MAP.casing)
  assert.equal(paint(6)['line-color'], MAP.minor)
})

test('a park is pale green, and ice is not a park', () => {
  assert.equal(paint(7)['fill-color'], MAP.park)
  assert.deepEqual(lightStyle(style).layers[8], style.layers[8])
})

test('labels get the muted colour and a white halo', () => {
  assert.equal(paint(3)['text-color'], MAP.label)
  assert.equal(paint(3)['text-halo-color'], MAP.halo)
})

test('the input is not mutated', () => {
  const before = JSON.stringify(style)
  lightStyle(style)
  assert.equal(JSON.stringify(style), before)
})

test('a layer of an unknown kind is left unchanged', () => {
  assert.deepEqual(lightStyle(style).layers[4], style.layers[4])
})
