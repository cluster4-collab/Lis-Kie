import { useState } from 'react'
import { BedDouble, Car, Plane, UtensilsCrossed } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import { KIND_META, STAY_KINDS, type Booking, type Settings } from '../lib/types'
import { fmt, gbp, nights } from '../lib/format'
import { tripDayBudget } from '../lib/autopilot'
import { Bar } from './ui'

const MEAL_CATS = ['Eating out', 'Coffee & drinks', 'Groceries']
type Key = 'stays' | 'flights' | 'meals' | 'misc'
const META: Record<Key, { label: string; field: keyof Settings; icon: typeof Plane; ask: string; color: string }> = {
  stays: { label: 'Stays', field: 'annual_stay_budget', icon: BedDouble, ask: 'Airbnbs, Booking.com and any swap deposits together.', color: '#E58A96' },
  flights: { label: 'Flights', field: 'annual_flight_budget', icon: Plane, ask: 'Every flight you book this year.', color: '#2D5DA8' },
  meals: { label: 'Meals', field: 'annual_meals_budget', icon: UtensilsCrossed, ask: 'Eating out, coffee and drinks, and groceries, on every trip.', color: '#E0A030' },
  misc: { label: 'Misc', field: 'annual_misc_budget', icon: Car, ask: 'Car hire, trains, petrol, activities and other trip extras.', color: '#5FB3A5' },
}

interface Line { id: string; label: string; sub: string; amount: number; color: string; booking?: Booking; planned?: boolean; date: string }

export function StayBudget({ year = 2027, onOpen }: { year?: number; onOpen?: (b: Booking) => void }) {
  const { bookings, trips, settings, expenses, budgets, priceFor, reload } = useData()
  const [tab, setTab] = useState<Key>('stays')
  const [value, setValue] = useState('')
  const [editing, setEditing] = useState(false)
  const y = String(year)
  const tripName = (id: string | null) => trips.find((t) => t.id === id)?.name ?? ''

  const bookingLines = (pred: (b: Booking) => boolean): Line[] => bookings
    .filter((b) => b.start_date.startsWith(y) && pred(b))
    .sort((a, b) => a.start_date.localeCompare(b.start_date))
    .map((b) => ({ date: b.start_date, id: b.id, booking: b, label: b.title, sub: `${KIND_META[b.kind].label} · ${tripName(b.trip_id)} · ${fmt(b.start_date, 'd MMM')}${b.end_date && STAY_KINDS.includes(b.kind) ? ` · ${nights(b.start_date, b.end_date)} nights` : ''}`, amount: b.cost, color: KIND_META[b.kind].bar }))

  const yearExp = expenses.filter((e) => e.spent_on.startsWith(y) && e.category !== 'Settle up')
  const today = new Date().toISOString().slice(0, 10)

  function lines(k: Key): Line[] {
    if (k === 'stays') return bookingLines((b) => STAY_KINDS.includes(b.kind))
    if (k === 'flights') return bookingLines((b) => b.kind === 'flight')
    if (k === 'meals') {
      const out: Line[] = []
      const home = yearExp.filter((e) => !e.trip_id && MEAL_CATS.includes(e.category)).reduce((s, e) => s + e.amount, 0)
      if (home) out.push({ date: '0000', id: 'home', label: 'Not on a trip', sub: 'Groceries, eating out and coffee outside trip dates', amount: home, color: '#E0A030' })
      for (const t of trips.filter((t) => t.start_date.startsWith(y))) {
        const spent = yearExp.filter((e) => e.trip_id === t.id && MEAL_CATS.includes(e.category)).reduce((s, e) => s + e.amount, 0)
        const plan = tripDayBudget(t, budgets, settings, priceFor(t.price_key)).lines.filter((l) => MEAL_CATS.includes(l.category)).reduce((s, l) => s + l.amount, 0)
        const upcoming = t.end_date >= today
        const amount = upcoming ? Math.max(spent, plan) : spent
        if (amount) out.push({ date: t.start_date, id: t.id, label: t.name, sub: upcoming && amount > spent ? `Planned from your habits · ${gbp(spent)} spent so far` : 'Spent', amount, color: '#F2C46D', planned: upcoming && amount > spent })
      }
      return out.sort((a, b) => a.date.localeCompare(b.date))
    }
    const out = bookingLines((b) => b.kind === 'car' || b.kind === 'train' || b.kind === 'other')
    for (const t of trips.filter((t) => t.start_date.startsWith(y))) {
      const spent = yearExp.filter((e) => e.trip_id === t.id && !MEAL_CATS.includes(e.category)).reduce((s, e) => s + e.amount, 0)
      if (spent) out.push({ date: t.start_date, id: 'x' + t.id, label: `${t.name} extras`, sub: 'Transport, petrol, activities and shopping spent', amount: spent, color: '#5FB3A5' })
    }
    return out.sort((a, b) => a.date.localeCompare(b.date))
  }

  const m = META[tab]
  const budget = settings[m.field] as number | null
  const ls = lines(tab)
  const total = ls.reduce((s, l) => s + l.amount, 0)

  async function saveBudget(e: React.FormEvent) {
    e.preventDefault()
    const v = Number(value)
    if (!v) return
    await supabase.from('settings').update({ [m.field]: v }).eq('id', 1)
    await reload(); setEditing(false); setValue('')
  }

  return (
    <section className="card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="eyebrow">{year} budgets</p><h2 className="display text-2xl font-semibold">Where the year's money goes</h2></div>
        <div className="grid w-full grid-cols-4 gap-1 sm:flex sm:w-auto">
          {(Object.keys(META) as Key[]).map((k) => {
            const Icon = META[k].icon
            const b = settings[META[k].field] as number | null
            const used = b ? (lines(k).reduce((s, l) => s + l.amount, 0) / b) * 100 : null
            return (
              <button key={k} onClick={() => { setTab(k); setEditing(false) }}
                className={`flex min-w-0 flex-col sm:min-w-[84px] items-center gap-1 rounded-2xl px-3 py-2 text-xs font-semibold transition ${tab === k ? 'bg-ink text-white' : 'text-muted hover:bg-grey-tint hover:text-ink'}`}>
                <Icon size={20} strokeWidth={1.8} />
                {META[k].label}
                <span className={`text-[10px] ${tab === k ? 'text-white/70' : ''}`}>{used == null ? 'Set budget' : `${used.toFixed(0)}% used`}</span>
              </button>
            )
          })}
        </div>
      </div>

      {!budget || editing ? (
        <form onSubmit={saveBudget} className="mt-5 flex flex-wrap items-end gap-3 rounded-2xl bg-sand p-4">
          <div className="min-w-[220px] flex-1">
            <p className="font-bold">What's your {year} {m.label.toLowerCase()} budget?</p>
            <p className="text-sm text-muted">{m.ask} Each item then shows how much of it it uses.</p>
          </div>
          <input className="input w-40" inputMode="decimal" placeholder="£ for the year" value={value} onChange={(e) => setValue(e.target.value.replace(/[^0-9.]/g, ''))} />
          <button className="btn-primary">Save</button>
          {editing && <button type="button" className="btn-ghost" onClick={() => setEditing(false)}>Cancel</button>}
        </form>
      ) : (
        <div className="mt-5">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-3xl font-extrabold">{gbp(total)} <span className="text-base font-semibold text-muted">of {gbp(budget)} · {((total / budget) * 100).toFixed(0)}%</span></p>
              <p className="text-sm text-muted">{budget - total >= 0 ? `${gbp(budget - total)} left` : `${gbp(total - budget)} over`} · {ls.length} item{ls.length === 1 ? '' : 's'}{tab === 'meals' ? ' · upcoming trips use planned amounts' : ''}</p>
            </div>
            <button className="text-sm font-semibold underline" onClick={() => { setValue(String(budget)); setEditing(true) }}>Change budget</button>
          </div>
          <div className="mt-3 flex h-3 w-full overflow-hidden rounded-full bg-grey-tint">
            {ls.map((l) => <span key={l.id} title={`${l.label} ${((l.amount / budget) * 100).toFixed(1)}%`} className="h-full border-r-2 border-white last:border-r-0" style={{ width: `${Math.min(100, (l.amount / budget) * 100)}%`, background: l.color, opacity: l.planned ? 0.55 : 1 }} />)}
          </div>
          {ls.length === 0 ? <p className="mt-4 text-sm text-muted">Nothing counted yet. Items appear here as you add them.</p> : (
            <ul className="mt-5 space-y-3.5">
              {ls.map((l) => (
                <li key={l.id} className={l.booking ? 'cursor-pointer' : ''} onClick={() => l.booking && onOpen?.(l.booking)}>
                  <div className="flex items-center gap-3 text-sm">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: l.color }} />
                    <div className="min-w-0 flex-1"><p className="truncate font-semibold">{l.label}</p><p className="truncate text-xs text-muted">{l.sub}</p></div>
                    <span className="shrink-0 font-bold">{gbp(l.amount)}</span>
                    <span className="w-14 shrink-0 text-right text-muted">{((l.amount / budget) * 100).toFixed(1)}%</span>
                  </div>
                  <div className="mt-1.5 pl-5"><Bar value={l.amount} max={budget} color="bg-ink/80" /></div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}
