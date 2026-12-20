import { useEffect, useState } from 'react'
import { supabase } from './supabase'

// Travel photos for a place, from the place-photos function (Unsplash when its key is set,
// otherwise the Wikivoyage banner). Cached in the browser for a week per place.

export interface PlacePhoto { url: string; thumb: string; credit: string; creditUrl: string }

const CACHE_KEY = 'lk-place-photos-v4'
const WEEK = 7 * 86400000
const cache: Record<string, { at: number; photos: PlacePhoto[]; source?: string }> = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}')
const inflight = new Map<string, Promise<PlacePhoto[]>>()

export async function placePhotos(place: string): Promise<PlacePhoto[]> {
  const key = place.trim().toLowerCase()
  if (!key) return []
  const hit = cache[key]
  if (hit && hit.photos.length && Date.now() - hit.at < (hit.source === 'unsplash' ? WEEK : 3600000)) return hit.photos
  if (!inflight.has(key)) {
    inflight.set(key, (async () => {
      const r = await supabase.functions.invoke('place-photos', { body: { place } })
      const photos = (r.data?.photos ?? []) as PlacePhoto[]
      cache[key] = { at: Date.now(), photos, source: r.data?.source }
      localStorage.setItem(CACHE_KEY, JSON.stringify(cache))
      inflight.delete(key)
      return photos
    })())
  }
  return inflight.get(key)!
}

export function usePlacePhotos(place: string | null | undefined) {
  const [photos, setPhotos] = useState<PlacePhoto[]>(() => (place ? cache[place.trim().toLowerCase()]?.photos ?? [] : []))
  useEffect(() => {
    let live = true
    if (place) placePhotos(place).then((p) => live && setPhotos(p)).catch(() => {})
    return () => { live = false }
  }, [place])
  return photos
}
