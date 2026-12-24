import { useCallback, useEffect, useState } from 'react'
import { ExternalLink, MapPin, Phone, RefreshCw, Star } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import type { Booking, Hotel } from '../lib/types'
import { ErrorText, Modal } from './ui'

const running = new Map<string, Promise<void>>()

/** One search per booking at a time, however often the page asks. */
function hotelDetails(body: { booking_id: string; action: 'find' | 'pick'; token?: string | null }) {
  const go = async () => {
    const r = await supabase.functions.invoke('hotel-details', { body })
    if (!r.error) return
    const j = await (r.error as { context?: Response }).context?.json?.().catch(() => null)
    throw new Error(j?.error ?? 'Could not reach the hotel search. Try again in a minute.')
  }
  if (!running.has(body.booking_id)) running.set(body.booking_id, go().finally(() => running.delete(body.booking_id)))
  return running.get(body.booking_id)!
}

const away = (h: Hotel) => h.away == null ? null : h.away < 1000 ? `${h.away} m from the booked address` : `${(h.away / 1000).toFixed(1)} km from the booked address`
const mapLink = (h: Hotel) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([h.name, h.address].filter(Boolean).join(', ') || `${h.lat},${h.lng}`)}`

/** The booked hotel's public details, found by name and address. Looks by itself the first time a booking is opened. */
export function HotelInfo({ booking: b }: { booking: Booking }) {
  const { reload } = useData()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [choosing, setChoosing] = useState(false)
  const [more, setMore] = useState(false)
  const l = b.listing
  const waiting = b.status !== 'estimate' && (!l || l.status === 'pending')

  const run = useCallback(async (action: 'find' | 'pick', token?: string | null) => {
    setBusy(true); setError(null)
    try { await hotelDetails({ booking_id: b.id, action, token }); await reload(); setChoosing(false) }
    catch (e) { setError((e as Error).message) }
    setBusy(false)
  }, [b.id, reload])

  useEffect(() => { if (waiting) run('find') }, [waiting, run])

  const h = l?.hotel
  const options = l?.options ?? []
  const again = <button className="btn-ghost" disabled={busy} onClick={() => run('find')}><RefreshCw size={14} className={busy ? 'animate-spin' : ''} />{busy ? 'Looking…' : l?.at ? 'Search again' : 'Find photos and details'}</button>

  if (!h) return (
    <section className="space-y-3 rounded-2xl bg-grey-tint p-4 text-sm">
      {busy && !l?.at ? <p role="status">Looking for this hotel's photos and details…</p>
        : l?.status === 'choose' ? <><p>We found a few hotels that could be this one.</p><div className="flex flex-wrap gap-2"><button className="btn-dark" onClick={() => setChoosing(true)}>Choose the right one</button>{again}</div></>
        : <>{l?.status === 'none' && <p>{options.length ? 'No hotel is linked to this booking.' : `We couldn't find ${b.title}. Check the place name, then search again.`}</p>}
          <div className="flex flex-wrap gap-2">{options.length > 0 && <button className="btn-ghost" onClick={() => setChoosing(true)}>Choose a hotel</button>}{again}</div></>}
      <ErrorText error={error} />
      {choosing && picker()}
    </section>
  )

  function picker() {
    return (
      <Modal title="Which hotel is it?" onClose={() => setChoosing(false)}>
        <ul className="divide-y divide-line">
          {options.map((o) => (
            <li key={o.token}>
              <button className="flex w-full items-center gap-3 py-3 text-left" disabled={busy} onClick={() => run('pick', o.token)}>
                {o.images[0] ? <img src={o.images[0]} alt="" referrerPolicy="no-referrer" className="h-16 w-20 shrink-0 rounded-xl object-cover" /> : <span className="h-16 w-20 shrink-0 rounded-xl bg-grey-tint" />}
                <span className="min-w-0 flex-1"><span className="block font-semibold">{o.name}</span>
                  <span className="block text-sm text-muted">{[o.rating && `${o.rating} out of 5`, away(o)].filter(Boolean).join(' · ')}</span></span>
                {o.token === h?.token && <span className="chip bg-teal-tint text-teal">Shown now</span>}
              </button>
            </li>
          ))}
        </ul>
        <ErrorText error={error} />
        <div className="mt-4 flex flex-wrap gap-2">{h && <button className="btn-ghost" disabled={busy} onClick={() => run('pick', null)}>None of these</button>}{again}</div>
        <p className="mt-3 text-xs text-muted">If it isn't here, edit the place name on the booking and search again.</p>
      </Modal>
    )
  }

  const long = (h.description?.length ?? 0) > 180
  return (
    <section className="space-y-3 rounded-2xl border border-line p-4 text-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold">{h.name}</p>
          <p className="flex flex-wrap items-center gap-x-1.5 text-muted">
            {h.rating != null && <><Star size={14} className="fill-ink text-ink" /><span className="font-semibold text-ink">{h.rating}</span>{h.reviews != null && <span>({h.reviews.toLocaleString('en-GB')} Google reviews)</span>}</>}
            {h.stars != null && <span>· {h.stars}-star</span>}
          </p>
        </div>
        <button className="shrink-0 font-semibold underline" onClick={() => setChoosing(true)}>Wrong hotel?</button>
      </div>
      {h.description && <p className="whitespace-pre-line">{long && !more ? `${h.description.slice(0, 160).replace(/\s+\S*$/, '')}… ` : `${h.description} `}{long && <button className="font-semibold underline" onClick={() => setMore(!more)}>{more ? 'Less' : 'More'}</button>}</p>}
      {(h.check_in || h.check_out) && <p className="text-muted">{[h.check_in && `Check-in from ${h.check_in}`, h.check_out && `check-out by ${h.check_out}`].filter(Boolean).join(', ')}</p>}
      {h.amenities.length > 0 && <div className="flex flex-wrap gap-1.5">{h.amenities.slice(0, more ? undefined : 8).map((a) => <span key={a} className="chip bg-grey-tint font-medium">{a}</span>)}</div>}
      <div className="flex flex-wrap gap-2">
        <a className="btn-ghost" href={mapLink(h)} target="_blank" rel="noreferrer"><MapPin size={14} />Map</a>
        {h.website && <a className="btn-ghost" href={h.website} target="_blank" rel="noreferrer">Hotel website<ExternalLink size={14} /></a>}
        {h.phone && <a className="btn-ghost" href={`tel:${h.phone.replace(/[^+\d]/g, '')}`}><Phone size={14} />Call</a>}
      </div>
      <ErrorText error={error} />
      {choosing && picker()}
    </section>
  )
}
