import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ImageUp, Share2 } from 'lucide-react'
import { useData } from '../lib/data'
import { toGBP } from '../lib/currency'
import { dateRange, fmt, gbp, todayISO } from '../lib/format'
import { parseBooking, type Money, type ParsedBooking } from '../lib/parseBooking'
import { readFiles, readHtml, takeShared, type Confirmation } from '../lib/readConfirmation'
import { STAY_KINDS, type Booking, type Trip } from '../lib/types'
import { BookingForm } from '../components/forms/BookingForm'
import { BookingDetail } from '../components/BookingDetail'
import { Bar, ErrorText } from '../components/ui'

const money = (m: Money) => `${m.currency} ${m.amount.toLocaleString('en-GB', { maximumFractionDigits: 2 })}`

/** Nights two date ranges share. */
function overlap(aStart: string, aEnd: string, bStart: string, bEnd: string) {
  const start = aStart > bStart ? aStart : bStart, end = aEnd < bEnd ? aEnd : bEnd
  return Math.max(0, (Date.parse(end) - Date.parse(start)) / 86_400_000)
}

function bestTrip(p: ParsedBooking, trips: Trip[]) {
  if (!p.start_date) return null
  const end = p.end_date ?? p.start_date
  const ranked = trips.map((t) => ({ t, n: overlap(p.start_date!, end, t.start_date, t.end_date) })).sort((a, b) => b.n - a.n)
  return ranked[0]?.n ? ranked[0].t : trips.find((t) => t.start_date <= p.start_date! && t.end_date >= p.start_date!) ?? null
}

/** The booking this confirmation belongs to: the same reference, or a planned stay over the same nights. */
function findMatches(p: ParsedBooking, bookings: Booking[]) {
  // Dates count too: a screenshot can misread a letter of the reference.
  const same = (p.reference && bookings.find((b) => b.reference?.replace(/\W/g, '').toUpperCase() === p.reference!.toUpperCase()))
    || bookings.find((b) => b.status !== 'estimate' && b.kind === p.provider && b.start_date === p.start_date && b.end_date === p.end_date) || undefined
  if (same) return { same, planned: [] }
  const { start_date: s, end_date: e } = p
  const planned = !s || !e ? [] : bookings
    .filter((b) => b.status === 'estimate' && STAY_KINDS.includes(b.kind) && b.end_date && overlap(s, e, b.start_date, b.end_date) > 0)
    .sort((a, b) => overlap(s, e, b.start_date, b.end_date!) - overlap(s, e, a.start_date, a.end_date!))
  return { same: undefined, planned }
}

interface Review { parsed: ParsedBooking; draft: Partial<Booking>; missing: string[]; converted: string | null; files: File[] }

export function Import() {
  const { trips, bookings } = useData()
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const [text, setText] = useState('')
  const [rich, setRich] = useState<{ text: string; from: Confirmation } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [review, setReview] = useState<Review | null>(null)
  const [target, setTarget] = useState<string | null>(null)
  const [open, setOpen] = useState<Booking | null>(null)
  const [blank, setBlank] = useState(false)
  const [progress, setProgress] = useState(0)
  const picked = useRef(false)

  const read = useCallback(async (get: () => Promise<Confirmation>, files: File[] = []) => {
    setBusy(true); setProgress(0); setError(null)
    try {
      const { text, links, blocks } = await get()
      const p = parseBooking(text, todayISO(), links, blocks)
      const score = [p.start_date, p.end_date, p.reference, p.total].filter(Boolean).length
      if (score < 2 && !p.cancelled) throw new Error("We couldn't find a booking in that. Make sure the dates show, and add more than one screenshot if the details are spread out.")
      let cost: number | undefined, dueAmount: number | null = null, converted: string | null = null
      if (p.total) {
        try {
          cost = await toGBP(p.total.amount, p.total.currency)
          if (p.due) dueAmount = p.due.currency === p.total.currency ? Math.round(cost * (p.due.amount / p.total.amount) * 100) / 100 : await toGBP(p.due.amount, p.due.currency)
          if (p.total.currency !== 'GBP') converted = `${money(p.total)} is about ${gbp(cost)} at today's rate.`
        } catch { converted = `The price is ${money(p.total)}, but we couldn't get today's exchange rate. Enter it in £.` }
      }
      const draft: Partial<Booking> = {
        kind: p.provider ?? 'booking', status: p.status,
        ...Object.fromEntries(Object.entries({
          title: p.title, reference: p.reference, start_date: p.start_date, start_time: p.start_time, end_date: p.end_date, end_time: p.end_time,
          cost, link: p.link, details: p.details, directions: p.directions, access_info: p.access_info,
          notes: [p.notes, p.total && p.total.currency !== 'GBP' && `Price ${money(p.total)}`].filter(Boolean).join('\n'),
        }).filter(([, v]) => v != null && v !== '')),
        due_date: p.due_date, due_amount: dueAmount,
      }
      const missing = [!p.provider && 'which site it is from', !p.title && 'the name', !p.start_date && 'check in', !p.end_date && 'check out', cost == null && 'the cost', !p.reference && 'the reference'].filter((x): x is string => !!x)
      setReview({ parsed: p, draft, missing, converted, files })
      setTarget(null)
      picked.current = false
    } catch (e) { setError((e as Error).message) }
    setBusy(false)
  }, [])

  const readAll = useCallback((files: File[]) => read(() => readFiles(files, setProgress), files), [read])

  // Arrived from the phone's Share menu
  const shared = params.get('shared')
  useEffect(() => {
    if (!shared) return
    setParams({}, { replace: true })
    takeShared().then((s) => {
      if (!s) return
      setText(s.text)
      if (s.files.length) readAll(s.files)
      else read(async () => ({ text: s.text, links: [] }))
    }).catch(() => setError("That didn't come through. Choose the screenshots here instead."))
  }, [shared, setParams, read, readAll])

  const matches = review ? findMatches(review.parsed, bookings) : null
  // A sole planned stay is almost always the one just booked, if this covers most of its nights.
  const planned = matches?.planned ?? []
  const covers = (b: Booking) => overlap(review!.parsed.start_date!, review!.parsed.end_date!, b.start_date, b.end_date!) >= 0.8 * overlap(b.start_date, b.end_date!, b.start_date, b.end_date!)
  const auto = matches?.same?.id ?? (planned.length === 1 && covers(planned[0]!) ? planned[0]!.id : null)
  const replacing = bookings.find((b) => b.id === (picked.current ? target : auto))
  const choose = (id: string | null) => { picked.current = true; setTarget(id); setReview((r) => r && { ...r }) }

  // Straight to the saved booking, where its hotel is looked up.
  const done = (trip: string | null, booking: string) => nav(`/trips?${new URLSearchParams({ ...(trip ? { trip } : {}), booking })}`)
  // An estimate's link and photos are only kept for an Airbnb over the same nights: a hotel is looked up afresh.
  const fresh = !!replacing && replacing.status === 'estimate' && !(review?.parsed.provider === 'airbnb' && replacing.kind === 'airbnb' && covers(replacing))

  if (review?.parsed.cancelled) {
    const same = matches?.same
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <h1 className="display text-4xl font-semibold">This looks like a cancellation</h1>
        <p className="text-sm text-muted">{same ? `It matches ${same.title}, ${dateRange(same.start_date, same.end_date ?? same.start_date)}. Open it to change or delete it.` : 'No booking in the app has this reference, so there is nothing to remove.'}</p>
        <div className="flex flex-wrap gap-2">
          {same && <button className="btn-primary" onClick={() => setOpen(same)}>Open {same.title}</button>}
          <button className="btn-ghost" onClick={() => setReview({ ...review, parsed: { ...review.parsed, cancelled: false } })}>It isn't cancelled, import it</button>
          <button className="btn-ghost" onClick={() => setReview(null)}>Back</button>
        </div>
        {open && <BookingDetail booking={open} onClose={() => setOpen(null)} />}
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div><p className="eyebrow">Trips & stays</p><h1 className="display text-4xl font-semibold">Import a booking</h1>
        <p className="mt-2 text-sm text-muted">Take a screenshot of the booking in the Airbnb or Booking.com app. We read the dates, price and reference, and you check them before anything is saved.</p></div>

      <div className="card space-y-3">
        <label className={`btn-primary w-full cursor-pointer py-4 text-base has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink ${busy ? 'pointer-events-none opacity-60' : ''}`}><ImageUp size={18} />{busy ? 'Reading…' : 'Choose screenshots or a PDF'}
          <input type="file" multiple className="sr-only" disabled={busy} accept="image/*,application/pdf"
            onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ''; if (f.length) readAll(f) }} />
        </label>
        {busy && <div role="status"><Bar value={progress} max={1} /><p className="mt-1.5 text-xs text-muted">Reading it on your device. The first time takes a little longer.</p></div>}
        <p className="text-center text-xs text-muted">Pick several at once if the details don't fit on one screen.</p>
        <ErrorText error={error} />
        {error && <button type="button" className="text-sm font-semibold underline" onClick={() => setBlank(true)}>Fill it in myself</button>}
      </div>

      <section className="rounded-3xl bg-grey-tint p-5 text-sm">
        <p className="flex items-center gap-2 font-bold"><Share2 size={16} />Quicker on Android</p>
        <p className="mt-1">Open this site in Chrome, tap the menu, then <b>Add to Home screen</b> and <b>Install</b>. After that you can take a screenshot, tap Share and pick Lis & Kie.</p>
      </section>

      <details className="card">
        <summary className="cursor-pointer font-semibold">Paste the text instead</summary>
        <form className="mt-3 space-y-3" onSubmit={(e) => {
          e.preventDefault()
          // Use the copied page itself, links included, unless the text was changed after pasting.
          read(async () => rich && rich.text === text ? rich.from : { text, links: [] })
        }}>
          <textarea className="input" rows={6} aria-label="Booking details" value={text} onChange={(e) => setText(e.target.value)} placeholder="Copy everything on the booking page, then paste it here."
            onPaste={(e) => {
              const html = e.clipboardData.getData('text/html')
              if (!html || text) return
              const from = readHtml(html)
              if (from.text.length < 40) return
              e.preventDefault(); setText(from.text); setRich({ text: from.text, from })
            }} />
          <button className="btn-dark w-full" disabled={busy || !text.trim()}>Read booking</button>
        </form>
      </details>

      {blank && <BookingForm kind="airbnb" onClose={() => setBlank(false)} onSaved={done} />}
      {review && matches && (
        <BookingForm key={replacing?.id ?? 'new'} existing={replacing} attach={review.files}
          draft={{
            ...review.draft,
            // Keep what was already written on the booking being updated.
            ...(replacing ? Object.fromEntries((['notes', 'directions', 'access_info', 'details'] as const).filter((k) => replacing[k]).map((k) => [k, review.draft[k] && !replacing[k]!.includes(review.draft[k]!) ? `${replacing[k]}${k === 'details' ? ' · ' : '\n'}${review.draft[k]}` : replacing[k]])) : {}),
            ...(fresh ? { images: [], link: review.draft.link ?? null } : {}),
            listing: (!fresh && replacing?.listing) || { status: 'pending', ...review.parsed.at },
            trip_id: replacing?.trip_id ?? bestTrip(review.parsed, trips)?.id ?? null,
          }}
          onClose={() => setReview(null)} onSaved={done}
          notice={<div className="space-y-2 text-sm">
            {matches.same && <p className="rounded-xl bg-blue-tint px-3 py-2">You already have this booking. Saving updates it.</p>}
            {planned.length > 0 && <div className="rounded-xl bg-blue-tint px-3 py-2">
              <p className="font-semibold">Is this one of your planned stays?</p>
              {planned.slice(0, 3).map((b) => (
                <label key={b.id} className="mt-1.5 flex items-start gap-2"><input type="radio" name="replace" className="mt-1 accent-ink" checked={replacing?.id === b.id} onChange={() => choose(b.id)} />
                  <span>Yes, replace the estimate for {b.title} ({fmt(b.start_date, 'd MMM')} to {fmt(b.end_date!, 'd MMM')}, {gbp(b.cost)})</span></label>
              ))}
              <label className="mt-1.5 flex items-start gap-2"><input type="radio" name="replace" className="mt-1 accent-ink" checked={!replacing} onChange={() => choose(null)} /><span>No, add it as a new booking</span></label>
            </div>}
            {review.missing.length > 0 && <p className="rounded-xl bg-amber-tint px-3 py-2 text-amber">We couldn't find {review.missing.join(', ').replace(/, ([^,]*)$/, ' or $1')}. Please fill that in.</p>}
            {!review.parsed.payment_known && <p className="rounded-xl bg-amber-tint px-3 py-2 text-amber">It doesn't say whether you've paid. Please set the status below.</p>}
            {review.files.some((f) => f.type.startsWith('image/')) && review.draft.reference && <p className="rounded-xl bg-sand px-3 py-2">Check the reference against your screenshot. Letters and numbers like O and 0 are easy to mix up.</p>}
            {review.converted && <p className="rounded-xl bg-sand px-3 py-2">{review.converted}</p>}
          </div>} />
      )}
    </div>
  )
}
