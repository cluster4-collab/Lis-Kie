import { useEffect, useState } from 'react'
import { useData } from '../lib/data'
import { KIND_META, STAY_KINDS, type Booking } from '../lib/types'
import { fmt, gbp, nights } from '../lib/format'
import { displayName, openAttachment, useAttachments } from '../lib/attachments'
import { stayShare } from '../lib/calc'
import { Modal } from './ui'
import { Lightbox, PhotoStrip } from './Photos'
import { HotelInfo } from './HotelInfo'
import { BookingForm } from './forms/BookingForm'

export function BookingDetail({ booking, onClose }: { booking: Booking; onClose: () => void }) {
  const { trips, settings, bookings } = useData()
  const b = bookings.find((x) => x.id === booking.id) ?? booking
  const [editing, setEditing] = useState(false)
  const [lightbox, setLightbox] = useState<number | null>(null)
  const [copied, setCopied] = useState(false)
  const { files } = useAttachments(b.id)
  const m = KIND_META[b.kind]
  const trip = trips.find((t) => t.id === b.trip_id)
  const isStay = STAY_KINDS.includes(b.kind)
  const share = isStay ? stayShare(b, settings.annual_stay_budget) : null

  const gone = !bookings.some((x) => x.id === booking.id)
  useEffect(() => { if (gone && !editing) onClose() }, [gone, editing, onClose])

  if (editing) return <BookingForm existing={b} onClose={() => { setEditing(false) }} />

  return (
    <Modal title={m.label} onClose={onClose} wide>
      <div className="space-y-5">
        {b.images.length > 0 && <PhotoStrip photos={b.images} onOpen={setLightbox} />}
        <div>
          <p className="text-sm font-semibold text-muted">{trip?.name ?? 'No trip'} · {fmt(b.start_date, 'EEE d MMM')}{b.start_time ? ` · ${b.start_time}` : ''}{b.end_date && b.end_date !== b.start_date ? ` to ${fmt(b.end_date, 'EEE d MMM')}${b.end_time ? ` · ${b.end_time}` : ''}` : ''}</p>
          <h3 className="text-2xl font-extrabold">{b.title}</h3>
          {b.details && <p className="mt-1 text-sm">{b.details}</p>}
          {b.reference && <p className="mt-1 text-sm text-muted">Reference <span className="font-mono font-semibold text-ink">{b.reference}</span></p>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xl font-extrabold">{gbp(b.cost)}</span>
          {isStay && b.end_date && <span className="text-sm text-muted">{nights(b.start_date, b.end_date)} {nights(b.start_date, b.end_date) === 1 ? 'night' : 'nights'} · {gbp(b.cost / Math.max(1, nights(b.start_date, b.end_date)))} a night</span>}
          {share != null && <span className="chip bg-rose-tint text-rose-dark">{share.toFixed(1)}% of the yearly stay budget</span>}
        </div>
        {b.kind === 'booking' && <HotelInfo booking={b} />}
        {b.kind === 'airbnb' && !b.images.length && <p className="rounded-2xl bg-grey-tint p-4 text-sm">To see photos, tap Share on the listing in Airbnb, copy the link, and add it under Edit. Airbnb doesn't let us look a home up by name.</p>}
        {b.directions && (
          <section className="rounded-2xl bg-blue-tint p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-blue">How to get there</p>
            <p className="mt-1 whitespace-pre-wrap text-sm">{b.directions}</p>
          </section>
        )}
        {b.access_info && (
          <section className="rounded-2xl bg-amber-tint p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wider text-amber">Access codes and check-in</p>
              <button className="text-xs font-semibold text-amber underline" onClick={() => { navigator.clipboard.writeText(b.access_info!); setCopied(true) }}>{copied ? 'Copied' : 'Copy'}</button>
            </div>
            <p className="mt-1 whitespace-pre-wrap font-mono text-sm">{b.access_info}</p>
          </section>
        )}
        {b.notes && (
          <section className="rounded-2xl bg-grey-tint p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-muted">Notes</p>
            <p className="mt-1 whitespace-pre-wrap text-sm">{b.notes}</p>
          </section>
        )}
        {files.length > 0 && (
          <section>
            <p className="label">{b.kind === 'flight' || b.kind === 'train' ? 'Boarding passes and tickets' : 'Documents'}</p>
            <div className="flex flex-wrap gap-2">
              {files.map((f) => <button key={f.path} className="btn-ghost" onClick={() => openAttachment(f.path)}>📎 {displayName(f.name)}</button>)}
            </div>
          </section>
        )}
        <div className="flex gap-2">
          {b.link && <a className="btn-ghost" href={b.link} target="_blank" rel="noreferrer">{/booking\.com/.test(b.link) ? 'Open on Booking.com' : 'Open listing'}</a>}
          <button className="btn-primary flex-1" onClick={() => setEditing(true)}>Edit, add notes or files</button>
        </div>
      </div>
      {lightbox != null && <Lightbox photos={b.images} start={lightbox} onClose={() => setLightbox(null)} />}
    </Modal>
  )
}
