import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useData } from '../lib/data'
import { tripTotals } from '../lib/calc'
import { tripDayBudget } from '../lib/autopilot'
import { dateRange, fmt, gbp, nights, todayISO } from '../lib/format'
import { KIND_META, type Booking, type BookingKind } from '../lib/types'
import { TripForm } from '../components/forms/TripForm'
import { BookingForm } from '../components/forms/BookingForm'
import { Empty } from '../components/ui'
import { BookingDetail } from '../components/BookingDetail'
import { FlightSuggestions } from '../components/FlightSuggestions'
import { StayBudget } from '../components/StayBudget'
import { Lightbox, PhotoStrip, TripCard, TripHero } from '../components/Photos'
import { usePlacePhotos } from '../lib/photos'

function payChip(b: Booking) {
  if (b.status === 'paid') return <span className="chip bg-teal-tint text-teal">Paid</span>
  if (b.status === 'swap') return <span className="chip bg-teal-tint text-teal">Swap</span>
  if (b.status === 'estimate') return <span className="chip bg-amber-tint text-amber">Estimate</span>
  return <span className="chip bg-amber-tint text-amber">{gbp(b.due_amount ?? b.cost)} due{b.due_date ? ` ${fmt(b.due_date, 'd MMM')}` : ''}</span>
}

export function Trips() {
  const { trips, bookings, budgets, expenses, settings, priceFor } = useData()
  const [params, setParams] = useSearchParams()
  const today = todayISO()
  const selectedId = params.get('trip') ?? trips.find((t) => t.end_date >= today)?.id ?? trips[0]?.id
  const trip = trips.find((t) => t.id === selectedId)
  const [newTrip, setNewTrip] = useState(false)
  const [editTrip, setEditTrip] = useState(false)
  const [newBooking, setNewBooking] = useState<BookingKind | null>(null)
  const [openBooking, setOpenBooking] = useState<Booking | null>(null)
  // Arriving from an import opens the booking it saved.
  const arrived = bookings.find((b) => b.id === params.get('booking'))
  useEffect(() => {
    if (!arrived) return
    setOpenBooking(arrived)
    setParams((p) => { p.delete('booking'); return p }, { replace: true })
  }, [arrived, setParams])
  const [lightbox, setLightbox] = useState<number | null>(null)
  const brollPhotos = usePlacePhotos(trip?.place)
  const broll = brollPhotos.map((p) => p.url)

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div><p className="eyebrow">2027</p><h1 className="display text-4xl font-semibold">Your trips</h1></div>
        <div className="flex flex-wrap justify-end gap-2"><Link to="/import" className="btn-ghost">Import a booking</Link><button className="btn-dark" onClick={() => setNewTrip(true)}>+ Plan a trip</button></div>
      </div>
      {trips.length === 0 ? (
        <Empty title="No trips yet">Start with a place and rough dates. You can add flights and stays after.</Empty>
      ) : (<>
        <div className="space-y-8">
          <div className="grid grid-cols-2 gap-x-5 gap-y-7 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {trips.map((t) => {
              const tot = tripTotals(t, bookings, budgets, expenses)
              const plan = tripDayBudget(t, budgets, settings, priceFor(t.price_key))
              const total = tot.booked + tot.estimate - tot.dayBudget + plan.lines.reduce((s, l) => s + l.amount, 0)
              return (
                <TripCard key={t.id} trip={t} selected={t.id === selectedId} onClick={() => setParams({ trip: t.id })}
                  subtitle={`${fmt(t.start_date, 'd MMM')} – ${fmt(t.end_date, 'd MMM')} · ${nights(t.start_date, t.end_date)} nights`} price={gbp(total)} />
              )
            })}
          </div>

          {trip && (() => {
            const tot = tripTotals(trip, bookings, budgets, expenses)
            const plan = tripDayBudget(trip, budgets, settings, priceFor(trip.price_key))
            const planTotal = plan.lines.reduce((s, l) => s + l.amount, 0)
            const legs = bookings.filter((b) => b.trip_id === trip.id)
            return (
              <section className="space-y-6">
                <div className="card overflow-hidden p-0">
                  <TripHero trip={trip} className="h-56 sm:h-72">
                    <div className="flex h-full flex-col justify-between p-5 text-white">
                      <button className="btn ml-auto bg-white/90 text-ink hover:bg-white" onClick={() => setEditTrip(true)}>Edit trip</button>
                      <div>
                        <h2 className="text-3xl font-extrabold drop-shadow">{trip.name}</h2>
                        <p className="text-sm font-semibold text-white/90">{dateRange(trip.start_date, trip.end_date)} · {nights(trip.start_date, trip.end_date)} nights · {trip.people} {trip.people === 1 ? 'person' : 'people'}</p>
                      </div>
                    </div>
                  </TripHero>
                  <div className="p-5">
                  {trip.notes && <p className="mb-3 text-sm">{trip.notes}</p>}
                  <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                    <div><dt className="text-muted">Booked</dt><dd className="text-lg font-bold">{gbp(tot.booked)}</dd></div>
                    <div><dt className="text-muted">Still to pay</dt><dd className="text-lg font-bold">{gbp(tot.due)}</dd></div>
                    <div><dt className="text-muted">Estimated</dt><dd className="text-lg font-bold">{gbp(tot.estimate - tot.dayBudget + planTotal)}</dd></div>
                    <div><dt className="text-muted">Spent so far</dt><dd className="text-lg font-bold">{gbp(tot.spent)}</dd></div>
                  </dl>
                  {broll.length > 1 && <div className="mt-4"><PhotoStrip photos={broll} onOpen={setLightbox} /><p className="mt-1 text-[11px] text-muted">Photos: {Array.from(new Set(brollPhotos.map((p) => p.credit.replace(' on Unsplash', '')))).slice(0, 4).join(', ')}{brollPhotos[0]?.credit.includes('Unsplash') ? ' on Unsplash' : ''}</p></div>}
                  </div>
                </div>

                <div className="card">
                  <h3 className="text-lg font-bold">Itinerary</h3>
                  {legs.length === 0 ? <p className="mt-3 text-sm text-muted">No bookings yet. Add flights and stays below.</p> : (
                    <ul className="mt-3 divide-y divide-line">
                      {legs.map((b) => {
                        const m = KIND_META[b.kind]
                        return (
                          <li key={b.id} className="flex cursor-pointer items-center gap-3 py-3" onClick={() => setOpenBooking(b)}>
                            {b.images[0]
                              ? <img src={b.images[0]} alt="" referrerPolicy="no-referrer" className="h-14 w-14 shrink-0 rounded-xl object-cover" />
                              : <span className={`grid h-14 w-14 shrink-0 place-items-center rounded-xl text-[11px] font-extrabold ${m.tint} ${m.ink}`}>{m.short}</span>}
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-muted">{m.label} · {fmt(b.start_date, 'EEE d MMM')}{b.start_time ? ` · ${b.start_time}` : ''}{b.end_date && b.end_date !== b.start_date ? ` to ${fmt(b.end_date, 'd MMM')} · ${nights(b.start_date, b.end_date)} nights` : ''}</p>
                              <p className="truncate font-semibold">{b.title}</p>
                              {(b.details || b.reference) && <p className="truncate text-sm text-muted">{[b.reference && `Ref ${b.reference}`, b.details].filter(Boolean).join(' · ')}</p>}
                              {(b.directions || b.access_info || b.notes) && <p className="text-xs font-semibold text-teal">{[b.directions && 'Directions', b.access_info && 'Access codes', b.notes && 'Notes'].filter(Boolean).join(' · ')}</p>}
                            </div>
                            <div className="text-right"><p className="font-bold">{gbp(b.cost)}</p>{payChip(b)}</div>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>

                <FlightSuggestions key={trip.id} trip={trip} />

                <div className="card">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-bold">Day-to-day costs</h3>
                    <Link to={`/budget?trip=${trip.id}`} className="text-sm font-semibold text-rose underline">{plan.source === 'saved' ? 'Adjust' : 'Work it out'}</Link>
                  </div>
                  <p className="text-sm text-muted">{plan.source === 'saved' ? 'Your saved budget for this trip.' : 'Worked out from your habits and local prices. Save it in Budget to lock it in.'}</p>
                  <ul className="mt-3 space-y-1.5 text-sm">
                    {plan.lines.map((l) => <li key={l.category} className="flex justify-between"><span>{l.category}</span><span className="font-semibold">{gbp(l.amount)}</span></li>)}
                  </ul>
                </div>

                <div className="card">
                  <h3 className="text-lg font-bold">Add a booking</h3>
                  <p className="text-sm text-muted">For house swaps, note who you swap with, keys and house rules.</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link to="/import" className="btn-dark">Import from a screenshot</Link>
                    {(['flight', 'airbnb', 'booking', 'swap', 'train', 'car', 'other'] as BookingKind[]).map((k) => (
                      <button key={k} className="btn-ghost" onClick={() => setNewBooking(k)}>+ {KIND_META[k].label}</button>
                    ))}
                  </div>
                </div>
              </section>
            )
          })()}
          <StayBudget onOpen={setOpenBooking} />
        </div>
      </>)}
      {newTrip && <TripForm onClose={() => setNewTrip(false)} />}
      {editTrip && trip && <TripForm existing={trip} onClose={() => setEditTrip(false)} />}
      {newBooking && <BookingForm kind={newBooking} tripId={trip?.id} onClose={() => setNewBooking(null)} />}
      {openBooking && <BookingDetail booking={openBooking} onClose={() => setOpenBooking(null)} />}
      {lightbox != null && <Lightbox photos={broll} start={lightbox} onClose={() => setLightbox(null)} />}
    </div>
  )
}
