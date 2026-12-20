import { useState } from 'react'
import { Link } from 'react-router-dom'
import { differenceInCalendarDays, format, getDayOfYear, parseISO } from 'date-fns'
import { useData, usePeople } from '../lib/data'
import { agendaItems } from '../lib/agenda'
import { settleText, tripTotals } from '../lib/calc'
import { todayOnTrip, tripDayBudget } from '../lib/autopilot'
import { dateRange, fmt, gbp, nights, todayISO } from '../lib/format'
import { KIND_META, STAY_KINDS } from '../lib/types'
import { Bar, Empty } from '../components/ui'
import { TripForm } from '../components/forms/TripForm'
import { tripColor } from '../lib/tripColors'
import { TripCard, TripHero } from '../components/Photos'
import { Search } from 'lucide-react'
import { StayBudget } from '../components/StayBudget'
import { BookingDetail } from '../components/BookingDetail'
import type { Booking } from '../lib/types'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function Overview() {
  const { trips, bookings, events, expenses, budgets, settings, me, currentTrip, priceFor } = useData()
  const people = usePeople()
  const [planning, setPlanning] = useState(false)
  const [openBooking, setOpenBooking] = useState<Booking | null>(null)
  const today = todayISO()
  const year = 2027

  const next = currentTrip ?? trips.find((t) => t.start_date > today) ?? null
  const upcoming = agendaItems(bookings, events, trips).filter((i) => i.date >= today).slice(0, 6)

  const yearTrips = trips.filter((t) => t.start_date.startsWith(String(year)) || t.end_date.startsWith(String(year)))
  const totals = yearTrips.map((t) => ({ t, ...tripTotals(t, bookings, budgets, expenses), plan: tripDayBudget(t, budgets, settings, priceFor(t.price_key)) }))
  const booked = totals.reduce((s, x) => s + x.booked, 0)
  const stays = bookings.filter((b) => STAY_KINDS.includes(b.kind) && b.status !== 'estimate' && yearTrips.some((t) => t.id === b.trip_id)).reduce((s, b) => s + b.cost, 0)
  const estimated = totals.reduce((s, x) => s + x.estimate - x.dayBudget + x.plan.lines.reduce((a, l) => a + l.amount, 0), 0)
  const travelTotal = booked + estimated
  const unsaved = totals.filter((x) => x.plan.source === 'worked out').length

  const month = today.slice(0, 7)
  const homeMonth = expenses.filter((e) => !e.trip_id && e.category !== 'Settle up' && e.spent_on.startsWith(month))
  const homeSpent = homeMonth.reduce((s, e) => s + e.amount, 0)
  const byCat = Object.entries(homeMonth.reduce<Record<string, number>>((m, e) => ({ ...m, [e.category]: (m[e.category] ?? 0) + e.amount }), {}))
    .sort((a, b) => b[1] - a[1])
  const settle = settleText(expenses, people)
  const now = new Date()
  const daysLeftInMonth = differenceInCalendarDays(new Date(now.getFullYear(), now.getMonth() + 1, 0), now)

  const live = currentTrip ? todayOnTrip(currentTrip, budgets, settings, priceFor(currentTrip.price_key), expenses) : null

  return (
    <div className="space-y-8">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-muted">{format(now, 'EEEE d MMMM yyyy')}</p>
          <h1 className="display mt-1 text-4xl font-semibold md:text-5xl">{me ? `Hi ${me.display_name}` : 'Your year of travel, in one place'}</h1>
        </div>
      </section>

      <button onClick={() => setPlanning(true)}
        className="mx-auto flex w-full max-w-3xl items-center rounded-full border border-[#dddddd] bg-white py-2 pl-6 pr-2 text-left shadow-[0_3px_12px_rgba(0,0,0,0.1)] transition hover:shadow-[0_6px_20px_rgba(0,0,0,0.14)]">
        <span className="min-w-0 flex-1"><span className="block text-xs font-bold">Where to next?</span><span className="block truncate text-sm text-muted">Plan a trip</span></span>
        <span className="hidden min-w-0 flex-1 border-l border-line pl-6 sm:block"><span className="block text-xs font-bold">When</span><span className="block text-sm text-muted">Add dates</span></span>
        <span className="hidden min-w-0 flex-1 border-l border-line pl-6 md:block"><span className="block text-xs font-bold">Who</span><span className="block text-sm text-muted">Lis &amp; Kie</span></span>
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-gradient-to-r from-[#e61e4d] to-[#d70466] text-white"><Search size={18} strokeWidth={2.5} /></span>
      </button>

      {currentTrip && live && (
        <section className="card border-rose/30 bg-rose-tint/40">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-rose-dark">Today in {currentTrip.place} · day {live.dayNo} of {nights(currentTrip.start_date, currentTrip.end_date) + 1}</p>
              <p className="mt-1 text-3xl font-extrabold">{gbp(live.left)} <span className="text-base font-semibold text-muted">left today of {gbp(live.allowance)}</span></p>
              <p className="mt-1 text-sm text-muted">Trip so far {gbp(live.spent)} of {gbp(live.total)} · {live.daysLeft} days to go</p>
            </div>
            <Link to="/budget?view=planner" className="btn-ghost">Trip budget</Link>
          </div>
          {settings.autopilot && live.nudges.map((n) => <p key={n} className="mt-3 rounded-xl bg-white px-3 py-2 text-sm">{n}</p>)}
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section className={`card ${next ? 'overflow-hidden p-0' : ''}`}>
          {!next && <p className="text-xs font-bold uppercase tracking-wider text-muted">Next up</p>}
          {next ? (
            <>
              <TripHero trip={next} className="h-52 sm:h-60">
                <div className="flex h-full flex-col justify-between p-5 text-white">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold uppercase tracking-wider text-white/90">{currentTrip ? 'Now' : 'Next up'}</p>
                    {!currentTrip && <span className="chip bg-white/90 text-rose-dark">{differenceInCalendarDays(parseISO(next.start_date), now)} days to go</span>}
                  </div>
                  <div>
                    <h2 className="text-3xl font-extrabold drop-shadow">{next.name}</h2>
                    <p className="text-sm font-semibold text-white/90">{dateRange(next.start_date, next.end_date)} · {nights(next.start_date, next.end_date)} nights</p>
                  </div>
                </div>
              </TripHero>
              <div className="p-5 pt-3">
              <ul className="space-y-2">
                {bookings.filter((b) => b.trip_id === next.id).slice(0, 5).map((b) => (
                  <li key={b.id} className="flex items-center gap-3 text-sm">
                    <span className={`chip ${KIND_META[b.kind].tint} ${KIND_META[b.kind].ink}`}>{KIND_META[b.kind].label}</span>
                    <span className="truncate">{b.title}</span>
                    <span className="ml-auto shrink-0 text-muted">{fmt(b.start_date, 'EEE d MMM')}{b.start_time ? ` ${b.start_time}` : ''}</span>
                  </li>
                ))}
                {bookings.every((b) => b.trip_id !== next.id) && <li className="text-sm text-muted">No bookings yet. Add flights and stays in Trips &amp; stays.</li>}
              </ul>
              <Link to={`/trips?trip=${next.id}`} className="mt-4 inline-block text-sm font-semibold text-rose underline">Open trip</Link>
              </div>
            </>
          ) : (
            <Empty title="No trips yet">Plan your first 2027 trip and it shows up on the year view and calendar.</Empty>
          )}
        </section>

        <section className="card">
          <p className="text-xs font-bold uppercase tracking-wider text-muted">2027 travel budget</p>
          <p className="mt-2 text-3xl font-extrabold">{gbp(travelTotal)}</p>
          {settings.annual_travel_budget ? (
            <div className="mt-2"><Bar value={travelTotal} max={settings.annual_travel_budget} /><p className="mt-1 text-xs text-muted">of {gbp(settings.annual_travel_budget)} set for the year</p></div>
          ) : <p className="text-xs text-muted">Set a yearly travel budget in Settings to track against it.</p>}
          <dl className="mt-4 grid grid-cols-3 gap-2 text-sm">
            <div><dt className="text-muted">Booked</dt><dd className="font-bold">{gbp(booked)}</dd></div>
            <div><dt className="text-muted">Stays</dt><dd className="font-bold">{gbp(stays)}</dd></div>
            <div><dt className="text-muted">Estimated</dt><dd className="font-bold">{gbp(estimated)}</dd></div>
          </dl>
          {unsaved > 0 && (
            <div className="mt-4 rounded-xl bg-amber-tint p-3 text-sm">
              <p className="font-semibold text-amber">{unsaved} trip{unsaved > 1 ? 's' : ''} using worked-out day costs</p>
              <p className="text-muted">Food, coffee and getting around are estimated from local prices.</p>
              <Link to="/budget?view=planner" className="mt-1 inline-block font-semibold text-amber underline">Check and save</Link>
            </div>
          )}
        </section>
      </div>

      {yearTrips.length > 0 && (
        <section>
          <div className="mb-4 flex items-end justify-between">
            <h2 className="display text-2xl font-semibold">Your {year} trips</h2>
            <Link to="/trips" className="text-sm font-semibold underline">Show all</Link>
          </div>
          <div className="grid grid-cols-2 gap-x-5 gap-y-6 sm:grid-cols-3 lg:grid-cols-5">
            {totals.map((x) => (
              <Link key={x.t.id} to={`/trips?trip=${x.t.id}`} className="min-w-0">
                <TripCard trip={x.t} subtitle={`${fmt(x.t.start_date, 'd MMM')} – ${fmt(x.t.end_date, 'd MMM')}`} price={gbp(x.booked + x.estimate - x.dayBudget + x.plan.lines.reduce((a, l) => a + l.amount, 0))} />
              </Link>
            ))}
          </div>
        </section>
      )}

      <StayBudget onOpen={setOpenBooking} />

      <section className="card">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">{year} at a glance</h2>
          <Link to="/calendar" className="text-sm font-semibold text-rose underline">Open calendar</Link>
        </div>
        <div className="mt-4 overflow-x-auto">
          <div className="min-w-[640px]">
            <div className="grid grid-cols-12 text-xs font-semibold text-muted">{MONTHS.map((m) => <div key={m}>{m}</div>)}</div>
            <div className="relative mt-2 h-auto space-y-1.5">
              {yearTrips.length === 0 && <p className="py-4 text-sm text-muted">Trips you plan appear here as bars across the year.</p>}
              {yearTrips.map((t) => {
                const s = parseISO(t.start_date < `${year}-01-01` ? `${year}-01-01` : t.start_date)
                const e = parseISO(t.end_date > `${year}-12-31` ? `${year}-12-31` : t.end_date)
                const left = ((getDayOfYear(s) - 1) / 365) * 100
                const width = Math.max(4, ((getDayOfYear(e) - getDayOfYear(s) + 1) / 365) * 100)
                return (
                  <Link key={t.id} to={`/trips?trip=${t.id}`} className="relative block h-8">
                    <span className="absolute top-0 flex h-8 items-center truncate rounded-lg px-2 text-xs font-semibold" style={{ left: `${left}%`, width: `${width}%`, minWidth: 90, background: tripColor(t, trips)!.tint, color: tripColor(t, trips)!.ink, borderLeft: `3px solid ${tripColor(t, trips)!.solid}` }}>
                      {t.name} · {format(s, 'd')}–{format(e, 'd MMM')}
                    </span>
                  </Link>
                )
              })}
            </div>
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="text-lg font-bold">Coming up</h2>
          {upcoming.length === 0 ? <p className="mt-3 text-sm text-muted">Nothing booked yet.</p> : (
            <ul className="mt-3 divide-y divide-line">
              {upcoming.map((u, i) => (
                <li key={i} className="flex items-center gap-3 py-3">
                  <div className="w-12 shrink-0 text-center">
                    <p className="text-[11px] font-bold text-muted">{fmt(u.date, 'MMM').toUpperCase()}</p>
                    <p className="text-xl font-extrabold leading-none">{fmt(u.date, 'd')}</p>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{u.title}{u.time ? ` · ${u.time}` : ''}</p>
                    <p className="truncate text-sm text-muted">{u.sub}</p>
                  </div>
                  <span className={`chip ${u.tint} ${u.ink}`}>{u.badge}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">Everyday spending · {format(now, 'MMMM')}</h2>
            <Link to="/money" className="text-sm font-semibold text-rose underline">See all</Link>
          </div>
          <p className="mt-3 text-3xl font-extrabold">{gbp(homeSpent)} {settings.everyday_budget ? <span className="text-base font-semibold text-muted">of {gbp(settings.everyday_budget)}</span> : null}</p>
          {settings.everyday_budget ? (
            <><div className="mt-2"><Bar value={homeSpent} max={settings.everyday_budget} /></div>
              <p className="mt-1 text-sm text-muted">{gbp(Math.max(0, settings.everyday_budget - homeSpent))} left · {daysLeftInMonth} days</p></>
          ) : <p className="text-sm text-muted">Set a monthly everyday budget in Settings.</p>}
          <ul className="mt-4 space-y-1.5 text-sm">
            {byCat.map(([c, v]) => <li key={c} className="flex justify-between"><span>{c}</span><span className="font-semibold">{gbp(v)}</span></li>)}
          </ul>
          <p className="mt-4 rounded-xl bg-grey-tint px-3 py-2 text-sm font-semibold">{settle.amount ? `${settle.text} ${gbp(settle.amount)}` : 'All square between you'}</p>
        </section>
      </div>

      {planning && <TripForm onClose={() => setPlanning(false)} />}
      {openBooking && <BookingDetail booking={openBooking} onClose={() => setOpenBooking(null)} />}
    </div>
  )
}
