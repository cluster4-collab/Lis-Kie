import { useEffect, useState } from 'react'

// Location "b-roll": photos from the place's Wikipedia article (free to use, no key needed).
// Cached in the browser so each place is looked up once.

const CACHE_KEY = 'lk-place-photos-v2'
const cache: Record<string, string[]> = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}')
const inflight = new Map<string, Promise<string[]>>()

function candidates(place: string) {
  const parts = place.split(/\s+and\s+|&|,|\//i).map((x) => x.trim()).filter(Boolean)
  return Array.from(new Set([place.trim(), ...parts]))
}

const API = 'https://en.wikipedia.org/w/api.php?format=json&formatversion=2&origin=*&redirects=1'

async function wikiPhotos(title: string): Promise<string[]> {
  const t = encodeURIComponent(title)
  const out: string[] = []
  const lead = await fetch(`${API}&action=query&prop=pageimages&piprop=original&titles=${t}`).then((r) => r.json()).catch(() => null)
  const leadSrc: string | undefined = lead?.query?.pages?.[0]?.original?.source
  if (leadSrc && /\.jpe?g$/i.test(leadSrc)) out.push(leadSrc)
  const all = await fetch(`${API}&action=query&generator=images&gimlimit=50&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=1280&titles=${t}`).then((r) => r.json()).catch(() => null)
  for (const p of all?.query?.pages ?? []) {
    const info = p.imageinfo?.[0]
    if (!info || info.mime !== 'image/jpeg' || info.width < 900 || info.width < info.height) continue
    if (/map|locator|flag|coat|logo|seal|diagram|chart|plan|portrait|signature/i.test(p.title ?? '')) continue
    const src = info.thumburl ?? info.url
    if (src && !out.some((o) => o.split('/').pop() === src.split('/').pop())) out.push(src)
    if (out.length >= 8) break
  }
  return out
}

export async function placePhotos(place: string): Promise<string[]> {
  const key = place.trim().toLowerCase()
  if (!key) return []
  if (cache[key]) return cache[key]
  if (!inflight.has(key)) {
    inflight.set(key, (async () => {
      let all: string[] = []
      for (const c of candidates(place)) {
        try { all = all.concat(await wikiPhotos(c)) } catch { /* ignore */ }
        if (all.length >= 6) break
      }
      cache[key] = all.slice(0, 8)
      localStorage.setItem(CACHE_KEY, JSON.stringify(cache))
      return cache[key]
    })())
  }
  return inflight.get(key)!
}

export function usePlacePhotos(place: string | null | undefined) {
  const [photos, setPhotos] = useState<string[]>(() => (place ? cache[place.trim().toLowerCase()] ?? [] : []))
  useEffect(() => {
    let live = true
    if (place) placePhotos(place).then((p) => live && setPhotos(p))
    return () => { live = false }
  }, [place])
  return photos
}
