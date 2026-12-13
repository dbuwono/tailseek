import assert from 'node:assert/strict'
import { test } from 'node:test'

import { parsePlaces, placeSearchUrl } from './parse-places.ts'

const feature = (properties: Record<string, unknown>, coordinates: unknown = [106.8272, -6.1754]) => ({
  geometry: { coordinates, type: 'Point' },
  properties,
  type: 'Feature',
})

test('reads a city as a point and a country as bounds, west-south-east-north', () => {
  const places = parsePlaces({
    features: [
      feature({
        country: 'Indonesia',
        extent: [106.31, -4.99, 106.97, -6.37],
        name: 'Jakarta',
        state: 'Java',
        type: 'city',
      }),
      feature({ country: 'Indonesia', extent: [95, 6, 141, -11], name: 'Indonesia', type: 'country' }, [113.9, -0.8]),
    ],
  })
  assert.deepEqual(places, [
    {
      bounds: null,
      detail: 'Java, Indonesia',
      id: 'Jakarta|Java, Indonesia',
      lat: -6.1754,
      lng: 106.8272,
      name: 'Jakarta',
    },
    { bounds: [95, -11, 141, 6], detail: '', id: 'Indonesia|', lat: -0.8, lng: 113.9, name: 'Indonesia' },
  ])
})

test('skips broken features and duplicates instead of throwing', () => {
  assert.deepEqual(parsePlaces(null), [])
  assert.deepEqual(parsePlaces({ features: 'nope' }), [])
  const places = parsePlaces({
    features: [
      null,
      feature({ name: '' }),
      feature({ name: 'Bali' }, ['x', 1]),
      feature({ country: 'Indonesia', name: 'Bali', type: 'state' }, [115.1, -8.4]),
      feature({ country: 'Indonesia', name: 'Bali', type: 'state' }, [115.2, -8.5]),
    ],
  })
  assert.equal(places.length, 1)
  assert.equal(places[0]!.bounds, null)
})

test('the bias is rounded to about 10 km and the query is encoded', () => {
  const url = placeSearchUrl(' São Paulo ', { lat: -6.27812, lng: 106.63144 })
  assert.ok(url.startsWith('https://photon.komoot.io/api/?q=S%C3%A3o%20Paulo&limit=5'))
  assert.ok(url.endsWith('&lat=-6.3&lon=106.6'))
  assert.ok(!placeSearchUrl('Bali', null).includes('lat='))
})
