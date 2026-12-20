import { useEffect, useState } from 'react'
import type { Trip } from '../lib/types'
import { usePlacePhotos, type PlacePhoto } from '../lib/photos'

/** Slow cross-fading slideshow of a trip's place, used as a header image. */
export function TripHero({ trip, className = '', children }: { trip: Trip; className?: string; children?: React.ReactNode }) {
  const found = usePlacePhotos(trip.place)
  const all: PlacePhoto[] = trip.cover_image ? [{ url: trip.cover_image, thumb: trip.cover_image, credit: '', creditUrl: '' }, ...found] : found
  const photos = all.map((p) => p.url)
  const [i, setI] = useState(0)
  useEffect(() => {
    if (photos.length < 2) return
    const t = setInterval(() => setI((x) => (x + 1) % photos.length), 6000)
    return () => clearInterval(t)
  }, [photos.length])
  return (
    <div className={`relative overflow-hidden bg-rose-tint ${className}`}>
      {photos.map((src, n) => (
        <img key={src} src={src} alt="" loading="lazy" referrerPolicy="no-referrer"
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-[1500ms] ${n === i ? 'opacity-100 kenburns' : 'opacity-0'}`} />
      ))}
      <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent" />
      <div className="relative h-full">{children}</div>
      {all[i]?.credit && (
        <a href={all[i]!.creditUrl} target="_blank" rel="noreferrer" className="absolute bottom-1.5 right-3 text-[10px] text-white/70 hover:text-white">Photo: {all[i]!.credit}</a>
      )}
    </div>
  )
}

export function TripThumb({ trip, className = '' }: { trip: Trip; className?: string }) {
  const found = usePlacePhotos(trip.place)
  const src = trip.cover_image ?? found[0]?.thumb
  if (!src) return <span className={`block bg-rose-tint ${className}`} />
  return <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" className={`object-cover ${className}`} />
}

export function PhotoStrip({ photos, onOpen }: { photos: string[]; onOpen?: (i: number) => void }) {
  const [broken, setBroken] = useState<string[]>([])
  if (!photos.some((p) => !broken.includes(p))) return null
  return (
    <div className="flex snap-x gap-2 overflow-x-auto pb-1">
      {photos.map((p, i) => (
        <button key={p} type="button" onClick={() => onOpen?.(i)} className={`shrink-0 snap-start ${broken.includes(p) ? 'hidden' : ''}`}>
          <img src={p} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken((b) => [...b, p])} className="h-28 w-40 rounded-xl object-cover sm:h-32 sm:w-48" />
        </button>
      ))}
    </div>
  )
}

export function Lightbox({ photos, start, onClose }: { photos: string[]; start: number; onClose: () => void }) {
  const [i, setI] = useState(start)
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight') setI((x) => (x + 1) % photos.length)
      if (e.key === 'ArrowLeft') setI((x) => (x - 1 + photos.length) % photos.length)
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [photos.length, onClose])
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90" onClick={onClose}>
      <img src={photos[i]} alt="" referrerPolicy="no-referrer" className="max-h-[90vh] max-w-[95vw] rounded-xl object-contain" onClick={(e) => { e.stopPropagation(); setI((i + 1) % photos.length) }} />
      <p className="absolute bottom-4 text-sm text-white/80">{i + 1} of {photos.length} · tap photo for next</p>
    </div>
  )
}

/** Airbnb-style listing card for a trip. */
export function TripCard({ trip, subtitle, price, selected, onClick }: { trip: Trip; subtitle: string; price: string; selected?: boolean; onClick?: () => void }) {
  return (
    <button onClick={onClick} className="group w-full min-w-0 text-left">
      <div className={`relative overflow-hidden rounded-2xl ${selected ? 'ring-2 ring-ink ring-offset-2' : ''}`}>
        <TripThumb trip={trip} className="aspect-[4/3] w-full transition duration-500 group-hover:scale-[1.04]" />
        {selected && <span className="absolute left-3 top-3 rounded-full bg-white px-3 py-1 text-xs font-bold shadow">Viewing</span>}
      </div>
      <div className="mt-2.5 flex items-start justify-between gap-2">
        <p className="truncate font-semibold">{trip.name}</p>
      </div>
      <p className="truncate text-sm text-muted">{subtitle}</p>
      <p className="mt-0.5 text-sm"><span className="font-semibold">{price}</span> <span className="text-muted">total</span></p>
    </button>
  )
}
