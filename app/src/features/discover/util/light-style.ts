import type { StyleSpecification } from '@maplibre/maplibre-react-native'

type Layer = StyleSpecification['layers'][number]

/** The colours of the light map: a pale ground, soft grey streets, pale green parks, blue water, muted labels. */
export const MAP = {
  building: '#E6E9ED',
  casing: '#DCE0E5',
  ground: '#F1F3F5',
  halo: '#FFFFFF',
  label: '#8A919C',
  minor: '#E2E5E9',
  park: '#DAEED6',
  road: '#FFFFFF',
  water: '#CDE5F6',
} as const

const has = (id: string, words: string[]) => words.some((w) => id.includes(w))

function recolour(layer: Layer): Layer {
  const id = layer.id.toLowerCase()
  const paint = { ...layer.paint } as Record<string, unknown>
  const layout = layer.layout as Record<string, unknown> | undefined
  switch (layer.type) {
    case 'background':
      paint['background-color'] = MAP.ground
      break
    case 'fill':
      if (has(id, ['water'])) paint['fill-color'] = MAP.water
      else if (has(id, ['landcover_ice', 'glacier'])) return layer
      else if (has(id, ['park', 'landcover', 'wood', 'grass'])) paint['fill-color'] = MAP.park
      else if (has(id, ['landuse', 'pier'])) paint['fill-color'] = MAP.ground
      else if (has(id, ['building'])) paint['fill-color'] = MAP.building
      else return layer
      break
    case 'fill-extrusion':
      paint['fill-extrusion-color'] = MAP.building
      break
    case 'line':
      if (has(id, ['water'])) paint['line-color'] = MAP.water
      else if (has(id, ['dash'])) return layer
      else if (has(id, ['casing'])) paint['line-color'] = MAP.casing
      else if (has(id, ['minor', 'path', 'subtle', 'rail', 'transit', 'pier'])) paint['line-color'] = MAP.minor
      else if (has(id, ['road', 'highway', 'street', 'bridge', 'tunnel'])) paint['line-color'] = MAP.road
      else return layer
      break
    case 'symbol':
      if (!layout?.['text-field']) return layer
      paint['text-color'] = MAP.label
      paint['text-halo-color'] = MAP.halo
      break
    default:
      return layer
  }
  return { ...layer, paint } as Layer
}

/** A copy of the OpenFreeMap Positron style recoloured to the light v3 map. The input is not changed. */
export function lightStyle(style: StyleSpecification): StyleSpecification {
  const copy = structuredClone(style)
  return { ...copy, layers: copy.layers.map(recolour) }
}
