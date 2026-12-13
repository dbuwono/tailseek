import assert from 'node:assert/strict'
import { test } from 'node:test'

import { CITY_ZOOM, parsePlaces, placeSearchUrl } from './parse-places.ts'

const result = (fields: Record<string, unknown>) => ({ latitude: -6.215, longitude: 106.845, ...fields })

test('reads a city, an island and a country, each with a zoom that frames it', () => {
  const places = parsePlaces({
    results: [
      result({ admin1: 'Jakarta Special Capital Region', country: 'Indonesia', feature_code: 'PPLC', name: 'Jakarta' }),
      result({
        admin1: 'Bali',
        country: 'Indonesia',
        feature_code: 'ISL',
        latitude: -8.33,
        longitude: 115,
        name: 'Bali',
      }),
      result({ country: 'Singapore', feature_code: 'PCLI', latitude: 1.37, longitude: 103.8, name: 'Singapore' }),
    ],
  })
  assert.deepEqual(places, [
    {
      detail: 'Jakarta Special Capital Region, Indonesia',
      id: 'Jakarta|Jakarta Special Capital Region, Indonesia',
      lat: -6.215,
      lng: 106.845,
      name: 'Jakarta',
      zoom: CITY_ZOOM,
    },
    { detail: 'Indonesia', id: 'Bali|Indonesia', lat: -8.33, lng: 115, name: 'Bali', zoom: 8 },
    { detail: '', id: 'Singapore|', lat: 1.37, lng: 103.8, name: 'Singapore', zoom: 4.5 },
  ])
})

test('skips broken results and duplicates instead of throwing', () => {
  assert.deepEqual(parsePlaces(null), [])
  assert.deepEqual(parsePlaces({ generationtime_ms: 0.4 }), [])
  const places = parsePlaces({
    results: [
      null,
      result({ name: '' }),
      result({ latitude: 'x', name: 'Canggu' }),
      result({ admin1: 'Bali', country: 'Indonesia', name: 'Canggu' }),
      result({ admin1: 'Bali', country: 'Indonesia', latitude: -8.65, name: 'Canggu' }),
    ],
  })
  assert.equal(places.length, 1)
  assert.equal(places[0]!.zoom, CITY_ZOOM)
})

test('the query is trimmed and encoded', () => {
  assert.equal(
    placeSearchUrl(' São Paulo '),
    'https://geocoding-api.open-meteo.com/v1/search?name=S%C3%A3o%20Paulo&count=5&language=en&format=json',
  )
})
