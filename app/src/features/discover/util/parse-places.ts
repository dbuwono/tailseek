export type Place = {
  id: string
  name: string
  detail: string
  lat: number
  lng: number
  /** West, south, east, north. Set only for a province or a country, which one zoom level cannot frame. */
  bounds: [number, number, number, number] | null
}

const LAYERS = ['city', 'district', 'locality', 'county', 'state', 'country']
const BROAD = new Set(['state', 'country'])

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null)
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

/** Photon (OSM) answers as-you-type place search with no key. The bias is rounded so it never pins the user. */
export function placeSearchUrl(query: string, near: { lat: number; lng: number } | null) {
  const params = [`q=${encodeURIComponent(query.trim())}`, 'limit=5', 'lang=en', ...LAYERS.map((l) => `layer=${l}`)]
  if (near) params.push(`lat=${near.lat.toFixed(1)}`, `lon=${near.lng.toFixed(1)}`)
  return `https://photon.komoot.io/api/?${params.join('&')}`
}

/** Read the answer defensively because it comes from a third party. */
export function parsePlaces(json: unknown): Place[] {
  const features = (json as { features?: unknown } | null)?.features
  if (!Array.isArray(features)) return []
  const seen = new Set<string>()
  const places: Place[] = []
  for (const feature of features as { geometry?: { coordinates?: unknown }; properties?: Record<string, unknown> }[]) {
    const coords = feature?.geometry?.coordinates
    const [lng, lat] = Array.isArray(coords) ? coords : []
    const p = feature?.properties ?? {}
    const name = text(p.name)
    if (!name || !finite(lat) || !finite(lng)) continue
    const detail = [text(p.state), text(p.country)].filter((part) => part && part !== name).join(', ')
    const id = `${name}|${detail}`
    if (seen.has(id)) continue
    seen.add(id)
    const e = p.extent
    const bounds =
      BROAD.has(String(p.type)) && Array.isArray(e) && e.length === 4 && e.every(finite)
        ? ([Math.min(e[0], e[2]), Math.min(e[1], e[3]), Math.max(e[0], e[2]), Math.max(e[1], e[3])] as Place['bounds'])
        : null
    places.push({ id, name, detail, lat, lng, bounds })
  }
  return places
}
