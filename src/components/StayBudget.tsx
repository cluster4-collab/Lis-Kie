import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import { KIND_META, STAY_KINDS, type Booking } from '../lib/types'
import { fmt, gbp, nights } from '../lib/format'
import { Bar } from './ui'

export function StayBudget({ year = 2027, onOpen }: { year?: number; onOpen?: (b: Booking) => void }) {
  const { bookings, trips, settings, reload } = useData()
  const [value, setValue] = useState('')
  const [editing, setEditing] = useState(false)
  const stays = bookings
    .filter((b) => STAY_KINDS.includes(b.kind) && b.start_date.startsWith(String(year)))
    .sort((a, b) => a.start_date.localeCompare(b.start_date))
  const total = stays.reduce((s, b) => s + b.cost, 0)
  const budget = settings.annual_stay_budget
  const nightsTotal = stays.reduce((s, b) => s + (b.end_date ? nights(b.start_date, b.end_date) : 0), 0)

  async function saveBudget(e: React.FormEvent) {
    e.preventDefault()
    const v = Number(value)
    if (!v) return
    await supabase.from('settings').update({ annual_stay_budget: v }).eq('id', 1)
    await reload(); setEditing(false)
  }

  if (!budget || editing)
    return (
      <form onSubmit={saveBudget} className="card flex flex-wrap items-end gap-3 bg-rose-tint/40">
        <div className="min-w-[220px] flex-1">
          <p className="font-bold">What's your {year} budget for stays?</p>
          <p className="text-sm text-muted">Airbnbs, Booking.com and any swap deposits together. Each stay then shows how much of it it uses.</p>
        </div>
        <input className="input w-36" inputMode="decimal" placeholder="£ for the year" value={value} onChange={(e) => setValue(e.target.value.replace(/[^0-9.]/g, ''))} autoFocus={editing} />
        <button className="btn-primary">Save</button>
        {editing && <button type="button" className="btn-ghost" onClick={() => setEditing(false)}>Cancel</button>}
      </form>
    )

  const left = budget - total
  return (
    <section className="card">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-muted">{year} stays budget</p>
          <p className="mt-1 text-2xl font-extrabold">{gbp(total)} <span className="text-base font-semibold text-muted">of {gbp(budget)} · {((total / budget) * 100).toFixed(0)}%</span></p>
          <p className="text-sm text-muted">{left >= 0 ? `${gbp(left)} left` : `${gbp(-left)} over`} · {stays.length} stay{stays.length === 1 ? '' : 's'} · {nightsTotal} nights{nightsTotal ? ` · ${gbp(total / nightsTotal)} a night on average` : ''}</p>
        </div>
        <button className="text-sm font-semibold text-rose underline" onClick={() => { setValue(String(budget)); setEditing(true) }}>Change budget</button>
      </div>
      <div className="mt-3 flex h-3 w-full overflow-hidden rounded-full bg-grey-tint">
        {stays.map((b) => (
          <span key={b.id} title={`${b.title} ${((b.cost / budget) * 100).toFixed(1)}%`} className="h-full border-r-2 border-white last:border-r-0" style={{ width: `${Math.min(100, (b.cost / budget) * 100)}%`, background: KIND_META[b.kind].bar }} />
        ))}
      </div>
      {stays.length === 0 ? <p className="mt-3 text-sm text-muted">Stays you add appear here with their share of the budget.</p> : (
        <ul className="mt-4 space-y-3">
          {stays.map((b) => {
            const pct = (b.cost / budget) * 100
            return (
              <li key={b.id} className="cursor-pointer" onClick={() => onOpen?.(b)}>
                <div className="flex items-center gap-2 text-sm">
                  <span className={`chip ${KIND_META[b.kind].tint} ${KIND_META[b.kind].ink}`}>{KIND_META[b.kind].label}</span>
                  <span className="truncate font-semibold">{b.title}</span>
                  <span className="hidden truncate text-muted sm:inline">· {trips.find((t) => t.id === b.trip_id)?.name ?? ''} · {fmt(b.start_date, 'd MMM')}</span>
                  <span className="ml-auto shrink-0 font-bold">{gbp(b.cost)}</span>
                  <span className="w-14 shrink-0 text-right text-muted">{pct.toFixed(1)}%</span>
                </div>
                <div className="mt-1"><Bar value={b.cost} max={budget} color="bg-rose" /></div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
