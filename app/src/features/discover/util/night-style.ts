import type { StyleSpecification } from '@maplibre/maplibre-react-native'

import { PX } from '../../pixel/util/pixel-colors.ts'

type Layer = StyleSpecification['layers'][number]

const WATER = PX.dusk
const PARK = PX.panel
const ROAD = PX.edge

const has = (id: string, words: string[]) => words.some((w) => id.includes(w))

function recolour(layer: Layer): Layer {
  const id = layer.id.toLowerCase()
  const paint = { ...layer.paint } as Record<string, unknown>
  const layout = layer.layout as Record<string, unknown> | undefined
  switch (layer.type) {
    case 'background':
      paint['background-color'] = PX.night
      break
    case 'fill':
      if (has(id, ['water'])) paint['fill-color'] = WATER
      else if (has(id, ['park', 'landuse', 'landcover', 'wood', 'grass'])) paint['fill-color'] = PARK
      else if (has(id, ['building'])) paint['fill-color'] = PX.sunk
      else return layer
      break
    case 'fill-extrusion':
      paint['fill-extrusion-color'] = PX.sunk
      break
    case 'line':
      if (has(id, ['water'])) paint['line-color'] = WATER
      else if (has(id, ['road', 'highway', 'street', 'bridge', 'tunnel', 'path', 'rail', 'transit'])) {
        paint['line-color'] = ROAD
      } else return layer
      break
    case 'symbol':
      if (!layout?.['text-field']) return layer
      paint['text-color'] = PX.dim
      paint['text-halo-color'] = PX.night
      break
    default:
      return layer
  }
  return { ...layer, paint } as Layer
}

/** A copy of the OpenFreeMap dark style recoloured to the night palette. The input is not changed. */
export function nightStyle(style: StyleSpecification): StyleSpecification {
  const copy = structuredClone(style)
  return { ...copy, layers: copy.layers.map(recolour) }
}
