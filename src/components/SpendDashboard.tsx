import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useData } from '../lib/data'
import { tripDayBudget } from '../lib/autopilot'
import { tripDays } from '../lib/prices'
import { dateRange, gbp, todayISO } from '../lib/format'
import { STAY_KINDS, type Booking, type Expense, type Trip } from '../lib/types'
import { tripColor } from '../lib/tripColors'
import { Empty } from './ui'

const SETTLE = 'Settle up'

// Categorical slots 1 to 3 of the validated chart palette, in fixed order.
const PARTS = [
  { key: 'booked', label: 'Booked', color: '#257de0', hint: 'Stays, flights and other bookings that are booked or paid' },
  { key: 'spent', label: 'Spent there', color: '#f47230', hint: 'Spending logged on the trip' },
  { key: 'planned', label: 'Still to come', color: '#00b894', hint: 'Estimated bookings plus the rest of the day-to-day budget' },
] as const
type PartKey = (typeof PARTS)[number]['key']

const GROUPS: { label: string; bookings?: (b: Booking) => boolean; expenses?: string[] }[] = [
  { label: 'Stays', bookings: (b) => STAY_KINDS.includes(b.kind) },
  { label: 'Flights', bookings: (b) => b.kind === 'flight' },
  { label: 'Car & transport', bookings: (b) => b.kind === 'car' || b.kind === 'train', expenses: ['Transport', 'Car & petrol', 'Petrol'] },
  { label: 'Eating out', expenses: ['Eating out'] },
  { label: 'Coffee & drinks', expenses: ['Coffee & drinks'] },
  { label: 'Groceries', expenses: ['Groceries'] },
  { label: 'Activities & shopping', expenses: ['Activities', 'Shopping', 'Gifts'] },
  { label: 'Bills & subscriptions', expenses: ['Bills & subscriptions', 'Home & bills'] },
  { label: 'Other', bookings: (b) => b.kind === 'other', expenses: ['Health', 'Other'] },
]

const committed = (b: Booking) => b.status !== 'estimate'

interface TripRow { trip: Trip; booked: number; spent: number; planned: number; total: number; perDay: number; budgetSource: string }

export function SpendDashboard() {
  const { trips, bookings, expenses, budgets, settings, priceFor } = useData()
  const today = todayISO()
  const years = useMemo(() => {
    const ys = new Set<number>([Number(today.slice(0, 4))])
    for (const t of trips) ys.add(Number(t.start_date.slice(0, 4)))
    return [...ys].sort()
  }, [trips, today])
  const [year, setYear] = useState(() => {
    const next = trips.find((t) => t.end_date >= today)
    return next ? Number(next.start_date.slice(0, 4)) : Number(today.slice(0, 4))
  })
  const [hover, setHover] = useState<{ id: string; part: PartKey } | null>(null)

  const y = String(year)
  const yTrips = trips.filter((t) => t.start_date.startsWith(y))
  const ids = new Set(yTrips.map((t) => t.id))
  const spend = (xs: Expense[]) => xs.filter((e) => e.category !== SETTLE)
  const yBookings = bookings.filter((b) => (b.trip_id ? ids.has(b.trip_id) : b.start_date.startsWith(y)))
  const yExpenses = spend(expenses.filter((e) => (e.trip_id ? ids.has(e.trip_id) : e.spent_on.startsWith(y))))
  const homeSpend = yExpenses.filter((e) => !e.trip_id).reduce((s, e) => s + e.amount, 0)
  const loose = yBookings.filter((b) => !b.trip_id)

  const rows: TripRow[] = yTrips.map((trip) => {
    const bs = bookings.filter((b) => b.trip_id === trip.id)
    const booked = bs.filter(committed).reduce((s, b) => s + b.cost, 0)
    const est = bs.filter((b) => !committed(b)).reduce((s, b) => s + b.cost, 0)
    const spent = spend(expenses.filter((e) => e.trip_id === trip.id)).reduce((s, e) => s + e.amount, 0)
    const plan = tripDayBudget(trip, budgets, settings, priceFor(trip.price_key))
    const dayBudget = plan.lines.reduce((s, l) => s + l.amount, 0)
    const remaining = trip.end_date < today ? 0 : Math.max(0, dayBudget - spent)
    const total = booked + spent + est + remaining
    return { trip, booked, spent, planned: est + remaining, total, perDay: total / Math.max(1, tripDays(trip)), budgetSource: plan.source }
  })
  const looseBooked = loose.filter(committed).reduce((s, b) => s + b.cost, 0)
  const looseEst = loose.filter((b) => !committed(b)).reduce((s, b) => s + b.cost, 0)

  const sum = (k: PartKey) => rows.reduce((s, r) => s + r[k], 0)
  const tripBooked = sum('booked') + looseBooked
  const tripSpent = sum('spent')
  const tripPlanned = sum('planned') + looseEst
  const tripsTotal = tripBooked + tripSpent + tripPlanned
  const grand = tripsTotal + homeSpend
  const travelBudget = settings.annual_travel_budget
  const maxRow = Math.max(1, ...rows.map((r) => r.total))

  const groups = GROUPS.map((g) => {
    const bs = g.bookings ? yBookings.filter(g.bookings) : []
    const es = g.expenses ? yExpenses.filter((e) => g.expenses!.includes(e.category)) : []
    const actual = bs.filter(committed).reduce((s, b) => s + b.cost, 0) + es.reduce((s, e) => s + e.amount, 0)
    const est = bs.filter((b) => !committed(b)).reduce((s, b) => s + b.cost, 0)
    return { label: g.label, actual, est, total: actual + est }
  })
  const known = new Set(GROUPS.flatMap((g) => g.expenses ?? []))
  const otherExp = yExpenses.filter((e) => !known.has(e.category)).reduce((s, e) => s + e.amount, 0)
  if (otherExp) { const o = groups.find((g) => g.label === 'Other')!; o.actual += otherExp; o.total += otherExp }
  const dayPlanLeft = tripPlanned - groups.reduce((s, g) => s + g.est, 0)
  const groupTotal = groups.reduce((s, g) => s + g.total, 0) + dayPlanLeft
  const maxGroup = Math.max(1, ...groups.map((g) => g.total), dayPlanLeft)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h2 className="text-2xl font-bold">Where the money goes in {year}</h2>
          <p className="text-sm text-muted">Every trip's bookings and spending, plus what's still to come.</p>
        </div>
        <div className="ml-auto flex items-center gap-1">
          <button className="btn-ghost px-3" disabled={year <= years[0]!} onClick={() => setYear(year - 1)} aria-label="Previous year">‹</button>
          <span className="w-16 text-center text-lg font-bold">{year}</span>
          <button className="btn-ghost px-3" disabled={year >= years.at(-1)!} onClick={() => setYear(year + 1)} aria-label="Next year">›</button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Tile label={`Total for ${year}`} value={gbp(grand)} note="Every trip, plus anything spent outside trip dates" strong />
        <Tile label="Trips, all in" value={gbp(tripsTotal)} note={travelBudget ? `${Math.round((tripsTotal / travelBudget) * 100)}% of your ${gbp(travelBudget)} travel budget` : 'Booked, spent and still to come'} />
        <Tile label="Booked and spent so far" value={gbp(tripBooked + tripSpent + homeSpend)} note={`${gbp(tripBooked)} booked · ${gbp(tripSpent + homeSpend)} spent`} />
        <Tile label="Still to come" value={gbp(tripPlanned)} note="Estimates and remaining trip budgets" />
      </div>

      <div className="card">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="text-lg font-bold">Spend per trip</h3>
          <div className="ml-auto flex flex-wrap gap-4 text-sm font-semibold">
            {PARTS.map((p) => <span key={p.key} className="flex items-center gap-2" title={p.hint}><span className="h-3 w-3 rounded-[4px]" style={{ background: p.color }} />{p.label}</span>)}
          </div>
        </div>
        {!rows.length ? <div className="mt-4"><Empty title={`No trips in ${year}`}>Add a trip and its bookings to see them here.</Empty></div> : (
          <ul className="mt-4 space-y-4">
            {rows.map((r) => {
              const c = tripColor(r.trip, trips)
              return (
                <li key={r.trip.id}>
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="h-2.5 w-2.5 self-center rounded-full" style={{ background: c?.solid }} />
                    <Link to={`/trips?trip=${r.trip.id}`} className="font-bold hover:underline">{r.trip.name}</Link>
                    <span className="text-sm text-muted">{dateRange(r.trip.start_date, r.trip.end_date)} · {tripDays(r.trip)} days</span>
                    <span className="ml-auto font-extrabold tabular-nums">{gbp(r.total)}</span>
                    <span className="w-24 text-right text-xs text-muted tabular-nums">{gbp(r.perDay)} a day</span>
                  </div>
                  <div className="relative mt-1.5 flex h-4 gap-[2px]" style={{ width: `${Math.max(2, (r.total / maxRow) * 100)}%` }}>
                    {PARTS.map((p) => r[p.key] > 0 && (
                      <div key={p.key} className="h-full rounded-[4px] transition-opacity"
                        style={{ flexGrow: r[p.key], flexBasis: 0, background: p.color, opacity: hover && (hover.id !== r.trip.id || hover.part !== p.key) ? 0.45 : 1 }}
                        onPointerEnter={() => setHover({ id: r.trip.id, part: p.key })} onPointerLeave={() => setHover(null)} />
                    ))}
                    {hover?.id === r.trip.id && (
                      <div className="pointer-events-none absolute left-0 top-6 z-10 whitespace-nowrap rounded-2xl bg-white px-3 py-2 text-xs shadow-soft ring-1 ring-line">
                        <b>{PARTS.find((p) => p.key === hover.part)!.label}: {gbp(r[hover.part])}</b>
                        <span className="text-muted"> · {PARTS.find((p) => p.key === hover.part)!.hint}</span>
                      </div>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-muted tabular-nums">{gbp(r.booked)} booked · {gbp(r.spent)} spent · {gbp(r.planned)} to come{r.budgetSource !== 'saved' && r.planned > 0 ? ' (day-to-day from typical prices)' : ''}</p>
                </li>
              )
            })}
            {(looseBooked + looseEst) > 0 && (
              <li className="text-sm text-muted">Bookings not linked to a trip: <b className="text-ink">{gbp(looseBooked + looseEst)}</b></li>
            )}
          </ul>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <div className="card">
          <h3 className="text-lg font-bold">By category</h3>
          <p className="text-sm text-muted">Across all trips. Solid is booked or spent, light is estimated.</p>
          <ul className="mt-4 space-y-3">
            {[...groups, { label: 'Day-to-day still planned', actual: 0, est: dayPlanLeft, total: dayPlanLeft }].filter((g) => g.total > 0.5).sort((a, b) => b.total - a.total).map((g) => (
              <li key={g.label}>
                <div className="flex items-baseline gap-2 text-sm">
                  <span className="font-semibold">{g.label}</span>
                  <span className="ml-auto font-bold tabular-nums">{gbp(g.total)}</span>
                  <span className="w-10 text-right text-xs text-muted tabular-nums">{Math.round((g.total / Math.max(1, groupTotal)) * 100)}%</span>
                </div>
                <div className="mt-1 flex h-2.5 gap-[2px]" style={{ width: `${Math.max(1.5, (g.total / maxGroup) * 100)}%` }}>
                  {g.actual > 0 && <div className="h-full rounded-[4px] bg-ink" style={{ flexGrow: g.actual, flexBasis: 0 }} title={`${gbp(g.actual)} booked or spent`} />}
                  {g.est > 0 && <div className="h-full rounded-[4px] bg-[#cfcfcf]" style={{ flexGrow: g.est, flexBasis: 0 }} title={`${gbp(g.est)} estimated`} />}
                </div>
              </li>
            ))}
            {groupTotal < 0.5 && <li className="text-sm text-muted">Nothing booked or spent yet.</li>}
          </ul>
        </div>

        <div className="card overflow-x-auto">
          <h3 className="text-lg font-bold">Totals table</h3>
          <table className="mt-3 w-full min-w-[320px] text-sm">
            <thead><tr className="text-left text-muted"><th className="py-2 font-semibold">Trip</th><th className="text-right font-semibold">Booked</th><th className="text-right font-semibold">Spent</th><th className="text-right font-semibold">To come</th><th className="text-right font-semibold">Total</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.trip.id} className="border-t border-line">
                  <td className="py-2 font-semibold">{r.trip.name}</td>
                  {[r.booked, r.spent, r.planned, r.total].map((v, i) => <td key={i} className={`text-right tabular-nums ${i === 3 ? 'font-bold' : ''}`}>{gbp(v)}</td>)}
                </tr>
              ))}
              {(looseBooked + looseEst) > 0 && (
                <tr className="border-t border-line"><td className="py-2 font-semibold">Other bookings</td><td className="text-right tabular-nums">{gbp(looseBooked)}</td><td className="text-right">–</td><td className="text-right tabular-nums">{gbp(looseEst)}</td><td className="text-right font-bold tabular-nums">{gbp(looseBooked + looseEst)}</td></tr>
              )}
              {homeSpend > 0 && <tr className="border-t border-line"><td className="py-2 font-semibold">Not on a trip</td><td className="text-right">–</td><td className="text-right tabular-nums">{gbp(homeSpend)}</td><td className="text-right">–</td><td className="text-right font-bold tabular-nums">{gbp(homeSpend)}</td></tr>}
              <tr className="border-t-2 border-ink font-bold">
                <td className="py-2">Total</td>
                <td className="text-right tabular-nums">{gbp(tripBooked)}</td>
                <td className="text-right tabular-nums">{gbp(tripSpent + homeSpend)}</td>
                <td className="text-right tabular-nums">{gbp(tripPlanned)}</td>
                <td className="text-right tabular-nums">{gbp(grand)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

function Tile({ label, value, note, strong }: { label: string; value: string; note: string; strong?: boolean }) {
  return (
    <div className={`card ${strong ? 'text-white' : ''}`} style={strong ? { background: '#222222', borderColor: '#222222' } : undefined}>
      <p className={`text-sm font-semibold ${strong ? 'text-white/70' : 'text-muted'}`}>{label}</p>
      <p className="mt-1 text-2xl font-extrabold tabular-nums md:text-3xl">{value}</p>
      <p className={`mt-1 text-xs ${strong ? 'text-white/70' : 'text-muted'}`}>{note}</p>
    </div>
  )
}
