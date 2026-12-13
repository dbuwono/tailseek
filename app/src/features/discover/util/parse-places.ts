export type Place = {
  id: string
  name: string
  detail: string
  lat: number
  lng: number
  /** Frames the whole place: a country, an island or province, or a city with its rooms as separate pins. */
  zoom: number
}

/** About 20 km across on a phone: a whole city, with its rooms as separate pins. */
export const CITY_ZOOM = 11.5

// GeoNames feature codes: PCL* is a country; ADM1, ISL and RGN are provinces, islands and regions.
const zoomFor = (code: string) => (code.startsWith('PCL') ? 4.5 : /^(ADM1|ISLS?|RGN)$/.test(code) ? 8 : CITY_ZOOM)

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null)
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

/** Open-Meteo's geocoder needs no key and serves apps; public Photon answers 403 to Android's HTTP client. */
export function placeSearchUrl(query: string) {
  return `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query.trim())}&count=5&language=en&format=json`
}

/** Read the answer defensively because it comes from a third party. */
export function parsePlaces(json: unknown): Place[] {
  const results = (json as { results?: unknown } | null)?.results
  if (!Array.isArray(results)) return []
  const seen = new Set<string>()
  const places: Place[] = []
  for (const r of results as (Record<string, unknown> | null)[]) {
    const name = text(r?.name)
    const lat = r?.latitude
    const lng = r?.longitude
    if (!r || !name || !finite(lat) || !finite(lng)) continue
    const detail = [text(r.admin1), text(r.country)].filter((part) => part && part !== name).join(', ')
    const id = `${name}|${detail}`
    if (seen.has(id)) continue
    seen.add(id)
    places.push({ detail, id, lat, lng, name, zoom: zoomFor(String(r.feature_code ?? '')) })
  }
  return places
}
