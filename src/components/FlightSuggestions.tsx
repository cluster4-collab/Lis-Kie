import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { addDays, formatDistanceToNow, parseISO } from 'date-fns'
import { ArrowRight, Check, ExternalLink, Plane, RefreshCw, SlidersHorizontal } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import { fmt, gbp, iso, todayISO } from '../lib/format'
import type { FlightPrefs, Trip } from '../lib/types'
import { AIRPORTS } from '../lib/airports'
import {
  DEFAULT_PREFS, HORIZON_DAYS, airportCountry, airportLabel, airportTown, cabinName, hasLegroom, sortOffers, changesAirport, clock, day, daysOver, hm, hopType, isAirport, isDirect,
  isTight, matchesPlan, offerForm, pitchOf, planFor, previousTrip, rank, samePlan, seatTip,
  type Badge, type FlightOption, type FlightPlan, type FlightSearch, type Offer,
} from '../lib/flights'
import { ErrorText, Field, Modal, Seg } from './ui'

class SearchError extends Error { constructor(message: string, public code?: string) { super(message) } }

async function callFlights<T>(body: object): Promise<T> {
  const r = await supabase.functions.invoke('flight-suggestions', { body })
  if (r.error) {
    const j = await (r.error as { context?: Response }).context?.json?.().catch(() => null)
    throw new SearchError(j?.error ?? 'Could not reach the flight search. Try again in a minute.', j?.code)
  }
  return r.data as T
}

// One live search per trip and date at a time, however often the panel mounts.
const inflight = new Map<string, Promise<FlightSearch>>()
function runSearch(trip_id: string, date: string) {
  const key = `${trip_id} ${date}`
  if (!inflight.has(key)) inflight.set(key, callFlights<FlightSearch>({ action: 'search', trip_id, date }).finally(() => inflight.delete(key)))
  return inflight.get(key)!
}

/** Keeps every trip's saved route in step with the calendar, so the weekly update searches the right flights. */
function useFlightPlans() {
  const { trips } = useData()
  const [saved, setSaved] = useState<Map<string, FlightPlan> | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    supabase.from('flight_plans').select('*').then(({ data, error }) => {
      if (error) setError(error.message)
      else setSaved(new Map((data as FlightPlan[]).map((p) => [p.trip_id, p])))
    })
  }, [])
  const store = useCallback(async (plans: FlightPlan[]) => {
    const { error } = await supabase.from('flight_plans').upsert(plans.map((p) => ({ ...p, updated_at: new Date().toISOString() })))
    if (error) return setError(error.message)
    setSaved((m) => new Map([...(m ?? []), ...plans.map((p) => [p.trip_id, p] as const)]))
  }, [])
  useEffect(() => {
    if (!saved || error) return
    const changed = trips.map((t) => planFor(t, trips, saved.get(t.id))).filter((p) => !samePlan(p, saved.get(p.trip_id)))
    if (changed.length) store(changed)
  }, [saved, trips, store, error])
  return { saved, store, error }
}

const BADGE_STYLE: Record<Badge, string> = {
  'Best for you': 'bg-ink text-white', Cheapest: 'bg-teal-tint text-teal', Quickest: 'bg-blue-tint text-blue', 'Most legroom': 'bg-amber-tint text-amber',
}

export function FlightSuggestions({ trip }: { trip: Trip }) {
  const { trips, bookings, settings, reload } = useData()
  const { saved, store, error: planError } = useFlightPlans()
  const prefs = { ...DEFAULT_PREFS, ...settings.flight_prefs }
  const plan = useMemo(() => planFor(trip, trips, saved?.get(trip.id)), [trip, trips, saved])
  const planStored = samePlan(plan, saved?.get(trip.id))
  const prev = previousTrip(trip, trips)
  const hop = hopType(plan.from_codes, plan.to_codes)
  const today = todayISO()
  const lastOnSale = iso(addDays(parseISO(today), HORIZON_DAYS))
  const booked = bookings.find((b) => b.trip_id === trip.id && b.kind === 'flight' && b.status !== 'estimate')
  const planned = bookings.find((b) => b.trip_id === trip.id && b.kind === 'flight' && b.status === 'estimate' && b.suggested)

  const [searches, setSearches] = useState<Record<string, FlightSearch> | null>(null)
  const [date, setDate] = useState(trip.start_date)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<SearchError | null>(null)
  const [anyway, setAnyway] = useState(false)
  const [cabin, setCabin] = useState<'economy' | 'premium' | null>(null)
  const [filter, setFilter] = useState<'all' | 'direct' | 'stops'>('all')
  const [showAll, setShowAll] = useState(false)
  const [editRoute, setEditRoute] = useState(false)
  const [editPrefs, setEditPrefs] = useState(false)
  const [choosing, setChoosing] = useState<FlightOption | null>(null)
  const searchedFor = useRef('')
  const wanted = useRef(date)

  useEffect(() => {
    supabase.from('flight_searches').select('*').eq('trip_id', trip.id).then(({ data, error }) => {
      if (error) setError(new SearchError(error.message))
      else setSearches(Object.fromEntries((data as FlightSearch[]).map((s) => [s.depart_date, s])))
    })
  }, [trip.id])

  const fresh = (d: string) => { const s = searches?.[d]; return s && matchesPlan(s, plan) ? s : null }
  const current = fresh(date)
  const main = fresh(trip.start_date)
  const hasRoute = plan.from_codes.length > 0 && plan.to_codes.length > 0
  const tooEarly = trip.start_date > lastOnSale
  const past = trip.start_date < today
  const active = hasRoute && !tooEarly && !past && (hop === 'fly' || anyway) && (!booked || anyway)

  const search = useCallback(async (d: string) => {
    setBusy(true); setError(null)
    try {
      const s = await runSearch(trip.id, d)
      setSearches((m) => ({ ...m, [d]: s }))
    } catch (e) { if (wanted.current === d) setError(e as SearchError) }
    if (wanted.current === d) setBusy(false)
  }, [trip.id])

  // A new date, route or party size starts again from the planned date.
  const signature = [plan.depart_date, plan.from_codes, plan.to_codes, plan.adults].join('/')
  useEffect(() => { setDate(plan.depart_date); wanted.current = plan.depart_date; setBusy(false); setError(null); setShowAll(false) }, [signature, plan.depart_date])

  // First look at a trip: fetch its flights once. After that it's the weekly update or the Refresh button.
  useEffect(() => {
    if (!active || !searches || !planStored || main || busy || searchedFor.current === signature) return
    searchedFor.current = signature
    search(plan.depart_date)
  }, [active, searches, planStored, main, busy, search, signature, plan.depart_date])

  function pickDate(d: string) {
    setDate(d); setShowAll(false); setError(null); wanted.current = d; setBusy(false)
    if (!fresh(d)) search(d)
  }

  const res = current?.results
  const premium = res?.options.filter((o) => o.cabin === 'premium') ?? []
  const shownCabin = cabin === 'economy' || !premium.length ? 'economy' : 'premium'
  const inCabin = res?.options.filter((o) => o.cabin === shownCabin) ?? []
  const directCount = inCabin.filter(isDirect).length
  const activeFilter = filter === 'direct' && !directCount ? 'all' : filter === 'stops' && directCount === inCabin.length ? 'all' : filter
  const { sorted, badges } = rank(inCabin.filter((o) => activeFilter === 'all' || isDirect(o) === (activeFilter === 'direct')), plan.adults, prefs)
  const landsLater = sorted.length > 0 && date === trip.start_date && sorted.slice(0, 4).every((o) => daysOver(o) > 0)
  const dayBefore = iso(addDays(parseISO(trip.start_date), -1))

  const header = (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 className="text-lg font-bold">Suggested flights</h3>
        {hasRoute && <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-sm text-muted">
          <span>{airportTown(plan.from_codes[0]!)}{prev && !plan.from_custom ? ` (from ${prev.name})` : ''}</span>
          <ArrowRight size={14} aria-label="to" /><span>{airportTown(plan.to_codes[0]!)}</span>
          <span>· {plan.adults} {plan.adults === 1 ? 'person' : 'people'} ·</span>
          <button className="font-semibold text-ink underline" onClick={() => setEditRoute(true)}>Change airports</button>
        </p>}
      </div>
      {active && <div className="flex gap-2">
        <button className="btn-ghost px-3" aria-label="Flight preferences" title="Flight preferences" onClick={() => setEditPrefs(true)}><SlidersHorizontal size={16} /></button>
        <button className="btn-ghost" disabled={busy || !planStored} onClick={() => search(date)}><RefreshCw size={16} className={busy ? 'animate-spin' : ''} />{busy ? 'Checking…' : 'Refresh'}</button>
      </div>}
    </div>
  )

  const note = (text: React.ReactNode, action?: React.ReactNode) => (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-grey-tint p-4 text-sm"><p className="min-w-0 flex-1 basis-56">{text}</p>{action}</div>
  )

  let bodyEl: React.ReactNode
  if (planError) bodyEl = <ErrorText error={planError} />
  else if (!saved || !searches) bodyEl = error ? <ErrorText error={error.message} /> : <Skeleton />
  else if (past) bodyEl = note('This trip has already started, so there are no flights to suggest.')
  else if (!hasRoute) bodyEl = note(
    !plan.from_codes.length && !prev ? `This is your first stop, so tell us where you'll fly from.` : `We're not sure which airport to use for ${!plan.to_codes.length ? trip.place : prev?.place}.`,
    <button className="btn-dark" onClick={() => setEditRoute(true)}>Choose airports</button>)
  else if (hop === 'domestic' && !anyway) bodyEl = note(`No flight needed. ${prev && !plan.from_custom ? `${prev.name} and ${trip.name} are both` : 'Both ends are'} in ${countryIn(plan.to_codes[0]!)}.`, <button className="text-sm font-semibold underline" onClick={() => setAnyway(true)}>See flights anyway</button>)
  else if (booked && !anyway) bodyEl = note(<>You already have a flight for this trip: <b>{booked.title}</b>.</>, <button className="btn-ghost" onClick={() => setAnyway(true)}>See flights anyway</button>)
  else if (tooEarly) bodyEl = note(<>Airlines haven't put these flights on sale yet. They usually open about 11 months ahead, so expect options here from around <b>{fmt(iso(addDays(parseISO(trip.start_date), -HORIZON_DAYS)), 'd MMMM yyyy')}</b>.</>)
  else bodyEl = (
    <div className="mt-4 space-y-4">
      {main && main.results.nearby.length > 1 && <DateStrip search={main} selected={date} planned={trip.start_date} disabled={busy} onPick={pickDate} />}

      {error && (error.code === 'no_key'
        ? <p className="rounded-2xl bg-sand p-4 text-sm">Live fares aren't connected yet. Once the SerpApi key is saved in Supabase, press Refresh and your flights will appear here.</p>
        : <ErrorText error={error.message} />)}
      {busy && !current && <Skeleton label={`Checking live fares for ${fmt(date, 'EEE d MMM')}…`} />}

      {res && <>
        <div className="flex flex-wrap items-center gap-2">
          {premium.length > 0 && <Seg value={shownCabin} onChange={(v) => { setCabin(v); setShowAll(false) }} options={[{ value: 'premium', label: 'Premium economy' }, { value: 'economy', label: 'Economy' }]} />}
          {directCount > 0 && directCount < inCabin.length && <Seg value={activeFilter} onChange={(v) => { setFilter(v); setShowAll(false) }} options={[{ value: 'all', label: 'All' }, { value: 'direct', label: 'Direct' }, { value: 'stops', label: 'With a stop' }]} />}
          {res.level && shownCabin === 'economy' && date === trip.start_date && <span className={`chip ${res.level === 'low' ? 'bg-teal-tint text-teal' : res.level === 'high' ? 'bg-amber-tint text-amber' : 'bg-grey-tint text-ink'}`}>
            Fares are {res.level} for this route{res.typical ? ` (usually ${gbp(res.typical[0])} to ${gbp(res.typical[1])})` : ''}
          </span>}
        </div>
        {res.long_haul && !premium.length && <p className="text-sm text-muted">{res.premium_failed ? "Premium economy couldn't be checked this time. Refresh to try again." : 'No premium economy found on this date, so these are economy flights.'}</p>}
        {landsLater && dayBefore >= today && <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-blue-tint px-4 py-3 text-sm text-blue">
          <span>These land the day after your trip starts. Leave on {fmt(dayBefore, 'EEE d MMM')} to arrive on your first day.</span>
          <button className="font-bold underline" disabled={busy} onClick={() => pickDate(dayBefore)}>See {fmt(dayBefore, 'EEE d MMM')}</button>
        </div>}
        {!inCabin.length && <p className="rounded-2xl bg-grey-tint p-4 text-sm">No flights found for {fmt(date, 'EEE d MMM')}. Try a nearby date or change the airports.</p>}
        {inCabin.length > 0 && !directCount && <p className="text-sm text-muted">No direct {shownCabin === 'premium' ? 'premium economy ' : ''}flights on this date, so the shortest comfortable connections come first.</p>}
        <ul className="space-y-3">
          {sorted.slice(0, showAll ? undefined : 4).map((o) => (
            <OptionCard key={o.id} o={o} adults={plan.adults} minLayover={prefs.min_layover} badges={badges.get(o.id) ?? []}
              added={!!planned && planned.title === titleOf(o) && planned.start_time === clock(o.legs[0]!.dep) && planned.start_date === day(o.legs[0]!.dep)}
              onChoose={() => setChoosing(o)} />
          ))}
        </ul>
        {sorted.length > 4 && <button className="btn-ghost w-full" onClick={() => setShowAll(!showAll)}>{showAll ? 'Show fewer' : `Show ${sorted.length - 4} more`}</button>}
        <p className="text-xs text-muted">
          Checked {formatDistanceToNow(parseISO(current!.searched_at), { addSuffix: true })} on Google Flights. Prices are one way for {plan.adults === 1 ? '1 person' : plan.adults === 2 ? 'both of you' : `all ${plan.adults} of you`} and can change until you book.
          {prefs.weekly && plan.auto && !booked ? ' Your planned date updates by itself every week.' : ''}{res.searches_left != null ? ` ${res.searches_left} live searches left this month.` : ''}
          {' '}Legroom is the airline's standard seat. Whether an exit row or extra legroom seat is free only shows on the seat map when you book.
        </p>
      </>}
    </div>
  )

  return (
    <div className="card">
      {header}
      {bodyEl}
      {editRoute && <RouteForm plan={plan} fromName={prev?.name} toName={trip.name} auto={planFor(trip, trips)} onClose={() => setEditRoute(false)}
        onSave={async (p) => { await store([p]); setEditRoute(false) }} />}
      {editPrefs && <PrefsForm prefs={prefs} onClose={() => setEditPrefs(false)} onSaved={async () => { await reload(); setEditPrefs(false) }} />}
      {choosing && current && <ChooseFlight o={choosing} search={current} trip={trip} plannedId={planned?.id} minLayover={prefs.min_layover} onClose={() => setChoosing(null)} />}
    </div>
  )
}

/** Country name as it reads after "in". */
const countryIn = (code: string) => airportCountry(code).replace(/^(?=United |Netherlands|Philippines|Bahamas|Maldives|Seychelles)/, 'the ')
const titleOf = (o: FlightOption) => `${airportLabel(o.legs[0]!.from)} to ${airportLabel(o.legs.at(-1)!.to)}`

function Skeleton({ label }: { label?: string }) {
  return (
    <div className="mt-4 space-y-3" role="status" aria-label={label ?? 'Loading flights'}>
      {label && <p className="text-sm text-muted">{label}</p>}
      {[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-grey-tint" />)}
    </div>
  )
}

function DateStrip({ search, selected, planned, disabled, onPick }: { search: FlightSearch; selected: string; planned: string; disabled: boolean; onPick: (d: string) => void }) {
  const { nearby, nearby_route, nearby_direct } = search.results
  const base = nearby.find((n) => n.date === planned)?.price
  const low = Math.min(...nearby.map((n) => n.price))
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = strip.current, on = el?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (el && on) el.scrollLeft = on.offsetLeft - el.offsetLeft - (el.clientWidth - on.offsetWidth) / 2
  }, [selected])
  return (
    <div>
      <div ref={strip} className="flex snap-x gap-2 overflow-x-auto pb-1" role="group" aria-label="Nearby dates">
        {nearby.map((n) => {
          const saving = base ? base - n.price : 0
          return (
            <button key={n.date} aria-pressed={n.date === selected} disabled={disabled} onClick={() => onPick(n.date)}
              className={`min-w-[6.25rem] flex-1 snap-start rounded-2xl border px-2 py-2.5 text-center transition disabled:cursor-wait ${n.date === selected ? 'border-ink ring-1 ring-ink' : 'border-line hover:border-ink'}`}>
              <span className="block text-xs font-semibold text-muted">{fmt(n.date, 'EEE d MMM')}</span>
              <span className={`block font-bold ${n.price === low ? 'text-teal' : ''}`}>{gbp(n.price)}</span>
              <span className={`block text-[11px] ${saving > 0 ? 'font-semibold text-teal' : 'text-muted'}`}>{n.date === planned ? 'Your date' : saving > 0 ? `Save ${gbp(saving)}` : saving < 0 ? `${gbp(-saving)} more` : 'Same price'}</span>
            </button>
          )
        })}
      </div>
      <p className="mt-1.5 text-xs text-muted">Cheapest {nearby_direct ? 'direct ' : ''}economy fare each day, {nearby_route[0]} to {nearby_route[1]}. Pick a day to see its flights.</p>
    </div>
  )
}

function stopText(o: FlightOption) {
  if (isDirect(o)) return 'Direct'
  return `${o.layovers.length} stop${o.layovers.length > 1 ? 's' : ''} · ${o.layovers.map((l) => `${hm(l.mins)} in ${airportTown(l.code)}`).join(', ')}`
}

function Warnings({ o, minLayover }: { o: FlightOption; minLayover: number }) {
  const w = [
    isTight(o, minLayover) && 'Tight connection', o.layovers.some((l) => l.overnight) && 'Overnight wait', changesAirport(o) && 'Change of airport',
    o.legs.some((l) => l.late) && 'Often runs 30+ min late',
  ].filter(Boolean)
  return w.length ? <p className="text-xs font-semibold text-amber">{w.join(' · ')}</p> : null
}

function OptionCard({ o, adults, badges, minLayover, added, onChoose }: { o: FlightOption; adults: number; badges: Badge[]; minLayover: number; added: boolean; onChoose: () => void }) {
  const first = o.legs[0]!, last = o.legs.at(-1)!, pitch = pitchOf(o), over = daysOver(o)
  const [noLogo, setNoLogo] = useState(false)
  return (
    <li className={`rounded-2xl border p-4 transition hover:shadow-md ${badges.includes('Best for you') ? 'border-ink' : 'border-line'}`}>
      {(badges.length > 0 || added) && <div className="mb-3 flex flex-wrap gap-1.5">
        {badges.map((b) => <span key={b} className={`chip ${BADGE_STYLE[b]}`}>{b}</span>)}
        {added && <span className="chip bg-teal-tint text-teal"><Check size={12} className="mr-1" />In your itinerary</span>}
      </div>}
      <div className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-3 sm:grid-cols-[auto_1fr_auto]">
        {first.logo && !noLogo ? <img src={first.logo} onError={() => setNoLogo(true)} alt="" referrerPolicy="no-referrer" className="h-9 w-9 object-contain" /> : <Plane size={24} className="text-muted" />}
        <div className="min-w-0 space-y-0.5">
          <p className="text-lg font-bold tabular-nums">{clock(first.dep)} <span className="font-normal text-muted">{first.from}</span> – {clock(last.arr)}{over > 0 && <sup className="ml-0.5 text-xs font-semibold text-muted">+{over}</sup>} <span className="font-normal text-muted">{last.to}</span></p>
          <p className="text-sm"><span className={isDirect(o) ? 'font-semibold text-teal' : 'font-semibold'}>{stopText(o)}</span> · {hm(o.mins)}</p>
          <p className="text-sm text-muted">{Array.from(new Set(o.legs.map((l) => l.airline))).join(', ')} · {cabinName(o)}{pitch ? ` · ${pitch} in legroom` : ''}</p>
          <Warnings o={o} minLayover={minLayover} />
        </div>
        <div className="col-span-2 flex items-center justify-between gap-4 sm:col-span-1 sm:flex-col sm:items-end sm:gap-2">
          <p className="sm:text-right"><span className="text-xl font-extrabold">{gbp(o.price)}</span>{adults > 1 && <span className="block text-xs text-muted">{gbp(o.price / adults)} each</span>}</p>
          <button className="btn-primary shrink-0 whitespace-nowrap" onClick={onChoose}>View and book</button>
        </div>
      </div>
    </li>
  )
}

function ChooseFlight({ o, search, trip, plannedId, minLayover, onClose }: { o: FlightOption; search: FlightSearch; trip: Trip; plannedId?: string; minLayover: number; onClose: () => void }) {
  const { save } = useData()
  const [offers, setOffers] = useState<Offer[] | null>(null)
  const [googleUrl, setGoogleUrl] = useState(search.results.google_url)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [allOffers, setAllOffers] = useState(false)
  const asked = useRef(false)
  useEffect(() => {
    if (asked.current) return
    asked.current = true
    if (!o.token) return setOffers([])
    callFlights<{ offers: Offer[]; google_url: string | null }>({ action: 'offers', trip_id: trip.id, date: search.depart_date, token: o.token })
      .then((r) => { setOffers(sortOffers(r.offers, o.cabin)); if (r.google_url) setGoogleUrl(r.google_url) })
      .catch((e) => { setOffers([]); setError((e as Error).message) })
  }, [o, search.depart_date, trip.id])

  const first = o.legs[0]!, last = o.legs.at(-1)!
  async function add() {
    setSaving(true); setError(null)
    try {
      await save('bookings', {
        ...(plannedId ? { id: plannedId } : {}), kind: 'flight', trip_id: trip.id, title: titleOf(o), status: 'estimate', cost: o.price, suggested: true,
        start_date: day(first.dep), start_time: clock(first.dep), end_date: day(last.arr), end_time: clock(last.arr), link: googleUrl,
        details: [o.legs.map((l) => l.flight).join(' + '), stopText(o), cabinName(o)].join(' · '),
        notes: `Seats: ${seatTip(o)} Check it on the seat map when you book.`,
      })
      onClose()
    } catch (e) { setError((e as Error).message); setSaving(false) }
  }

  return (
    <Modal title={titleOf(o)} onClose={onClose} wide>
      <div className="space-y-5">
        <ol className="space-y-3">
          {o.legs.map((l, i) => (
            <li key={l.flight + l.dep}>
              {i > 0 && o.layovers[i - 1] && <p className="mb-3 rounded-xl bg-grey-tint px-3 py-2 text-sm">{hm(o.layovers[i - 1]!.mins)} wait in {airportTown(o.layovers[i - 1]!.code)} ({o.layovers[i - 1]!.code})</p>}
              <p className="text-sm text-muted">{fmt(day(l.dep), 'EEE d MMM')} · {l.airline} {l.flight}{l.plane ? ` · ${l.plane}` : ''}</p>
              <p className="font-semibold">{clock(l.dep)} {airportLabel(l.from)} <span className="font-normal text-muted">to</span> {clock(l.arr)} {airportLabel(l.to)}{day(l.arr) !== day(l.dep) ? `, ${fmt(day(l.arr), 'EEE d MMM')}` : ''}</p>
              <p className="text-sm text-muted">{hm(l.mins)} · {l.cabin ?? 'Economy'}{l.legroom ? ` · ${l.legroom} in legroom` : ''}</p>
            </li>
          ))}
        </ol>
        <Warnings o={o} minLayover={minLayover} />
        <section className="rounded-2xl bg-amber-tint p-4 text-sm">
          <p className="font-bold text-amber">Seats to go for</p>
          <p className="mt-1">{seatTip(o)} {offers?.some(hasLegroom) && o.cabin === 'economy' ? 'This airline sells a fare with extra legroom, marked below. ' : ''}We can't see whether a particular seat is still free, so check the airline's seat map before you pay.</p>
        </section>
        <section>
          <h3 className="font-bold">Where to book</h3>
          {!offers ? <Skeleton label="Finding who sells this flight…" /> : (
            <ul className="mt-2 divide-y divide-line">
              {offers.slice(0, allOffers ? undefined : 5).map((f, i) => {
                const form = offerForm(f)
                return (
                  <li key={i} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="font-semibold">{f.seller}{f.airline && <span className="chip ml-2 bg-teal-tint text-teal">Airline direct</span>}{hasLegroom(f) && <span className="chip ml-2 bg-amber-tint text-amber">Extra legroom</span>}</p>
                      <p className="text-sm text-muted">{[f.fare, ...f.extras.filter((x) => !/extra legroom/i.test(x)).slice(0, 4)].filter(Boolean).join(' · ')}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      {f.price != null && <span className="font-bold">{gbp(f.price)}</span>}
                      {form ? <form action={form.url} method="post" target="_blank" rel="noopener">
                        {form.fields.map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
                        <button className="btn-primary">Book<ExternalLink size={14} /></button>
                      </form> : f.phone ? <a className="btn-ghost" href={`tel:${f.phone.replace(/[^+\d]/g, '')}`}>Call</a> : null}
                    </div>
                  </li>
                )
              })}
              {offers.length > 5 && <li className="py-3"><button className="text-sm font-semibold underline" onClick={() => setAllOffers(!allOffers)}>{allOffers ? 'Show fewer' : `Show ${offers.length - 5} more places to book`}</button></li>}
              {!offers.length && <li className="py-3 text-sm text-muted">No seller links came back for this flight. You can still book it from Google Flights.</li>}
            </ul>
          )}
        </section>
        <ErrorText error={error} />
        <div className="flex flex-wrap gap-2">
          {googleUrl && <a className="btn-ghost" href={googleUrl} target="_blank" rel="noreferrer">Open in Google Flights<ExternalLink size={14} /></a>}
          <button className="btn-dark flex-1" disabled={saving || !offers} onClick={add}>{saving ? 'Saving…' : plannedId ? 'Swap this into the itinerary' : 'Add to itinerary as planned'}</button>
        </div>
        <p className="text-xs text-muted">Adding it puts the cost in your budget as an estimate. It doesn't book anything.</p>
      </div>
    </Modal>
  )
}

function AirportPicker({ label, value, onChange }: { label: string; value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState('')
  const q = text.trim().toLowerCase()
  const matches = q.length < 2 ? [] : AIRPORTS.filter((a) => !value.includes(a[0]) && (a[0].toLowerCase() === q || `${a[1]} ${a[2]}`.toLowerCase().includes(q)))
    .sort((a, b) => Number(b[0].toLowerCase() === q) - Number(a[0].toLowerCase() === q)).slice(0, 6)
  const add = (code: string) => { onChange([...value, code].slice(0, 5)); setText('') }
  return (
    <div>
      <span className="label">{label}</span>
      {value.length > 0 && <div className="mb-2 flex flex-wrap gap-2">
        {value.map((c) => <button type="button" key={c} className="chip bg-grey-tint py-1.5" aria-label={`Remove ${airportLabel(c)}`} onClick={() => onChange(value.filter((x) => x !== c))}>{airportLabel(c)} ({c}) <span className="ml-1.5 text-muted">✕</span></button>)}
      </div>}
      <input className="input" aria-label={`Add an airport, ${label}`} placeholder="Add a city or airport code" value={text} onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (matches[0]) add(matches[0][0]) } }} />
      {matches.length > 0 && <ul className="mt-1 overflow-hidden rounded-xl border border-line">
        {matches.map((a) => <li key={a[0]}><button type="button" className="w-full px-3.5 py-2 text-left text-sm hover:bg-grey-tint" onClick={() => add(a[0])}>{airportLabel(a[0])} <span className="text-muted">({a[0]}, {a[3]})</span></button></li>)}
      </ul>}
    </div>
  )
}

function RouteForm({ plan, auto, fromName, toName, onSave, onClose }: { plan: FlightPlan; auto: FlightPlan; fromName?: string; toName: string; onSave: (p: FlightPlan) => Promise<void>; onClose: () => void }) {
  const [from, setFrom] = useState(plan.from_codes)
  const [to, setTo] = useState(plan.to_codes)
  const [busy, setBusy] = useState(false)
  const same = (a: string[], b: string[]) => String(a) === String(b)
  return (
    <Modal title="Airports for this flight" onClose={onClose}>
      <form className="space-y-5" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true)
        await onSave({ ...plan, from_codes: from, to_codes: to, from_custom: !same(from, auto.from_codes), to_custom: !same(to, auto.to_codes), auto: hopType(from, to) === 'fly' })
      }}>
        <AirportPicker label={fromName ? `Leaving ${fromName}` : 'Flying from'} value={from} onChange={setFrom} />
        <AirportPicker label={`Arriving for ${toName}`} value={to} onChange={setTo} />
        <p className="text-xs text-muted">Add up to five each side. We search them all together.</p>
        <button className="btn-primary w-full" disabled={busy || !from.length || !to.length || ![...from, ...to].every(isAirport)}>{busy ? 'Saving…' : 'Save airports'}</button>
      </form>
    </Modal>
  )
}

function PrefsForm({ prefs, onSaved, onClose }: { prefs: Required<FlightPrefs>; onSaved: () => Promise<void>; onClose: () => void }) {
  const [p, setP] = useState(prefs)
  const [error, setError] = useState<string | null>(null)
  return (
    <Modal title="Flight preferences" onClose={onClose}>
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault()
        const { error } = await supabase.from('settings').update({ flight_prefs: p }).eq('id', 1)
        if (error) setError(error.message); else await onSaved()
      }}>
        <p className="text-sm text-muted">Direct flights always come first, then the shortest comfortable connection, with more legroom moving a flight up. These apply to every trip.</p>
        <Field label="Show premium economy on flights over">
          <select className="input" value={p.long_hours} onChange={(e) => setP({ ...p, long_hours: Number(e.target.value) })}>{[4, 5, 6, 7, 8, 10].map((n) => <option key={n} value={n}>{n} hours</option>)}</select>
        </Field>
        <Field label="Shortest connection you're happy with">
          <select className="input" value={p.min_layover} onChange={(e) => setP({ ...p, min_layover: Number(e.target.value) })}>{[45, 60, 75, 90, 120].map((n) => <option key={n} value={n}>{n} minutes</option>)}</select>
        </Field>
        <label className="flex items-center gap-3 text-sm font-semibold"><input type="checkbox" className="h-5 w-5 accent-ink" checked={p.weekly} onChange={(e) => setP({ ...p, weekly: e.target.checked })} />Update suggestions every week</label>
        <ErrorText error={error} />
        <button className="btn-primary w-full">Save preferences</button>
      </form>
    </Modal>
  )
}
