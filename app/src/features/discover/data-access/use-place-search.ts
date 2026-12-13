import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { parsePlaces, placeSearchUrl, type Place } from '@/features/discover/util/parse-places'

const DEBOUNCE_MS = 300

/** Wait for a typing pause so each word costs one request, not one per letter. */
export function usePlaceSearch(query: string, near: { lat: number; lng: number } | null) {
  const typed = query.trim()
  const [q, setQ] = useState(typed)
  useEffect(() => {
    const id = setTimeout(() => setQ(typed), DEBOUNCE_MS)
    return () => clearTimeout(id)
  }, [typed])
  const search = useQuery({
    enabled: q.length >= 2,
    queryFn: async ({ signal }): Promise<Place[]> => {
      const res = await fetch(placeSearchUrl(q, near), { signal })
      if (!res.ok) throw new Error(`place search ${res.status}`)
      return parsePlaces(await res.json())
    },
    queryKey: ['places', q.toLowerCase(), near?.lat.toFixed(1), near?.lng.toFixed(1)],
    retry: 1,
    staleTime: Infinity,
  })
  return { ...search, settled: q === typed }
}
