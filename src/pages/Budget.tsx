import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import { computeBudget, STYLE_LABELS, tripDays, type Habits } from '../lib/prices'
import { gbp, gbp2, dateRange, todayISO } from '../lib/format'
import type { PriceSet } from '../lib/types'
import { ErrorText, Field, Modal, Seg } from '../components/ui'
import { SpendDashboard } from '../components/SpendDashboard'

function Stepper({ label, hint, value, unit, cost, onChange, min, max, step = 1 }: {
  label: string; hint: string; value: number; unit: string; cost?: string; onChange: (v: number) => void; min: number; max: number; step?: number
}) {
  return (
    <div className="flex items-center gap-3 border-b border-line py-3 last:border-0">
      <div className="min-w-0 flex-1"><p className="font-semibold">{label}</p><p className="text-xs text-muted">{hint}</p></div>
      <div className="flex items-center gap-2">
        <button className="grid h-8 w-8 place-items-center rounded-full border border-[#dddddd] text-lg" aria-label={`Fewer: ${label}`} onClick={() => onChange(Math.max(min, +(value - step).toFixed(1)))}>−</button>
        <span className="w-20 text-center text-sm font-bold">{value} {unit}</span>
        <button className="grid h-8 w-8 place-items-center rounded-full border border-[#dddddd] text-lg" aria-label={`More: ${label}`} onClick={() => onChange(Math.min(max, +(value + step).toFixed(1)))}>+</button>
      </div>
      {cost !== undefined && <span className="w-20 text-right font-bold">{cost}</span>}
    </div>
  )
}

function PriceEditor({ price, onClose }: { price: PriceSet; onClose: () => void }) {
  const { reload } = useData()
  const [p, setP] = useState(price)
  const [error, setError] = useState<string | null>(null)
  const fields: [keyof PriceSet, string][] = [['dinner', 'Dinner, mid-range (a person)'], ['lunch', 'Lunch (a person)'], ['coffee', 'Coffee (a cup)'], ['drink', 'Glass of wine or beer'], ['groceries_week', 'Groceries (a person a week)'], ['fuel_litre', 'Petrol (a litre)'], ['car_day', 'Car hire (a day)']]
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const { error } = await supabase.from('price_cache').upsert({
      key: p.key, label: p.label, dinner: p.dinner, lunch: p.lunch, coffee: p.coffee, drink: p.drink,
      groceries_week: p.groceries_week, fuel_litre: p.fuel_litre, car_day: p.car_day, source: 'edited', updated_at: new Date().toISOString(),
    })
    if (error) return setError(error.message)
    await reload(); onClose()
  }
  return (
    <Modal title={`Prices in ${price.label}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-sm text-muted">All in £. Change anything you know better, for example after your first shop or dinner there.</p>
        <div className="grid grid-cols-2 gap-3">
          {fields.map(([k, l]) => (
            <Field key={k} label={l}><input className="input" inputMode="decimal" value={String(p[k] ?? '')} onChange={(e) => setP({ ...p, [k]: Number(e.target.value.replace(/[^0-9.]/g, '')) || 0 })} /></Field>
          ))}
        </div>
        <ErrorText error={error} />
        <button className="btn-primary w-full">Save prices</button>
      </form>
    </Modal>
  )
}

export function Budget() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('view') === 'planner' || params.get('trip') ? 'planner' : 'dashboard'
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <p className="eyebrow">Budget</p>
          <h1 className="display text-3xl font-semibold md:text-4xl">{tab === 'dashboard' ? 'Spending dashboard' : 'Tell us how you live, we price it where you are'}</h1>
        </div>
        <div className="ml-auto">
          <Seg value={tab} onChange={(v) => setParams(v === 'planner' ? { view: 'planner' } : {})}
            options={[{ value: 'dashboard', label: 'Dashboard' }, { value: 'planner', label: 'Planner' }]} />
        </div>
      </div>
      {tab === 'dashboard' ? <SpendDashboard /> : <Planner params={params} setParams={setParams} />}
    </div>
  )
}

function Planner({ params, setParams }: { params: URLSearchParams; setParams: (p: Record<string, string>) => void }) {
  const { trips, bookings, settings, priceFor, budgets, reload, currentTrip } = useData()
  const today = todayISO()
  const place = params.get('trip') ?? currentTrip?.id ?? trips.find((t) => t.end_date >= today)?.id ?? 'home'
  const trip = trips.find((t) => t.id === place) ?? null
  const price = priceFor(trip ? trip.price_key : settings.home_price_key ?? 'uk-cotswolds')
  const [h, setH] = useState<Habits>({
    people: 2, dinners: settings.dinners_per_week, lunches: settings.lunches_per_week, coffees: Number(settings.coffees_per_day),
    drinks: settings.drinks_per_week, style: settings.dining_style, driving: false, rentalCar: false, kmPerDay: settings.km_per_day,
  })
  const [view, setView] = useState<'week' | 'whole'>('whole')
  const [editPrices, setEditPrices] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  useEffect(() => {
    const hasCar = trip ? bookings.some((b) => b.trip_id === trip.id && b.kind === 'car') : false
    setH((x) => ({ ...x, people: trip?.people ?? 2, driving: hasCar || (!trip && x.driving), rentalCar: hasCar }))
    setMsg(null)
  }, [trip?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const days = view === 'week' ? 7 : trip ? tripDays(trip) : 30
  const per = view === 'week' ? 'per week' : trip ? 'whole trip' : 'per month'
  const lines = computeBudget(price, h, days)
  const flights = trip ? bookings.filter((b) => b.trip_id === trip.id && b.kind === 'flight') : []
  const flightCost = view === 'whole' ? flights.reduce((s, b) => s + b.cost, 0) : 0
  const total = lines.reduce((s, l) => s + l.amount, 0) + flightCost
  const m = [0.7, 1, 1.6][h.style]!
  const saved = trip ? budgets.filter((b) => b.trip_id === trip.id) : []

  async function persistHabits(next: Habits) {
    setH(next)
    await supabase.from('settings').update({
      dinners_per_week: next.dinners, lunches_per_week: next.lunches, coffees_per_day: next.coffees,
      drinks_per_week: next.drinks, dining_style: next.style, km_per_day: next.kmPerDay, updated_at: new Date().toISOString(),
    }).eq('id', 1)
  }

  async function saveTripBudget() {
    if (!trip) return
    const whole = computeBudget(price, h, tripDays(trip))
    const rows = whole.filter((l) => l.amount > 0).map((l) => ({ trip_id: trip.id, category: l.category, amount: Math.round(l.amount), source: 'planner', updated_at: new Date().toISOString() }))
    await supabase.from('trip_budgets').delete().eq('trip_id', trip.id)
    const { error } = await supabase.from('trip_budgets').insert(rows)
    if (error) return setMsg(error.message)
    await reload()
    setMsg(`Saved as the ${trip.name} budget.`)
  }

  async function saveEveryday() {
    const month = computeBudget(price, h, 30)
    const v = Math.round(month.reduce((s, l) => s + l.amount, 0) / 10) * 10
    const { error } = await supabase.from('settings').update({ everyday_budget: v }).eq('id', 1)
    if (error) return setMsg(error.message)
    await reload()
    setMsg(`Everyday budget set to ${gbp(v)} a month.`)
  }

  const set = (k: keyof Habits) => (v: number) => persistHabits({ ...h, [k]: v })

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        <button className="pill" aria-pressed={place === 'home'} onClick={() => setParams({ view: 'planner', trip: 'home' })}>At home</button>
        {trips.filter((t) => t.end_date >= today || t.id === place).map((t) => (
          <button key={t.id} className="pill" aria-pressed={place === t.id} onClick={() => setParams({ view: 'planner', trip: t.id })}>{t.name}</button>
        ))}
      </div>

      <div className="card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-bold">Prices where you are: {price.label}</p>
            <p className="text-xs text-muted">{trip ? `From your trip: ${dateRange(trip.start_date, trip.end_date)}` : `Home base · ${settings.home_place}`} · {price.source === 'edited' ? 'your figures' : 'typical local prices, edit if you know better'}</p>
          </div>
          <button className="btn-ghost" onClick={() => setEditPrices(true)}>Edit prices</button>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[['Dinner, mid-range', gbp(price.dinner), 'a person'], ['Lunch', gbp(price.lunch), 'a person'], ['Coffee', gbp2(price.coffee), 'a cup'], ['Groceries', gbp(price.groceries_week), 'a person a week'], ['Petrol', gbp2(price.fuel_litre), 'a litre']].map(([l, v, s]) => (
            <div key={l} className="rounded-xl bg-grey-tint p-3"><p className="text-xs text-muted">{l}</p><p className="text-xl font-extrabold">{v}</p><p className="text-xs text-muted">{s}</p></div>
          ))}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <div className="space-y-6">
          <div className="card">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><h2 className="text-lg font-bold">A few questions about how you travel</h2><p className="text-xs text-muted">We remember your answers and reuse them on every trip.</p></div>
              <Seg value={h.style} onChange={(v) => persistHabits({ ...h, style: v })} options={STYLE_LABELS.map((l, i) => ({ value: i, label: l }))} />
            </div>
            <div className="mt-2">
              <Stepper label="How many of you?" hint="Everything scales with this" value={h.people} unit={h.people === 1 ? 'person' : 'people'} onChange={(v) => setH({ ...h, people: v })} min={1} max={12} />
              <Stepper label="Dinners out a week?" hint={`About ${gbp(price.dinner * m)} a person here`} value={h.dinners} unit="a week" onChange={set('dinners')} min={0} max={7} />
              <Stepper label="Lunches out a week?" hint={`About ${gbp(price.lunch * m)} a person here`} value={h.lunches} unit="a week" onChange={set('lunches')} min={0} max={7} />
              <Stepper label="Coffees a day, each?" hint={`About ${gbp2(price.coffee)} a cup here`} value={h.coffees} unit="a day" onChange={set('coffees')} min={0} max={6} step={0.5} />
              <Stepper label="Drinks out a week, each?" hint={`A glass of wine or a beer, about ${gbp2(price.drink)} here`} value={h.drinks} unit="a week" onChange={set('drinks')} min={0} max={14} />
            </div>
          </div>

          <div className="card">
            <h2 className="text-lg font-bold">Car and petrol</h2>
            <div className="mt-3 flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={h.driving} onChange={(e) => setH({ ...h, driving: e.target.checked, rentalCar: e.target.checked && h.rentalCar })} /> We'll be driving</label>
              {h.driving && trip && <label className="flex items-center gap-2"><input type="checkbox" checked={h.rentalCar} onChange={(e) => setH({ ...h, rentalCar: e.target.checked })} /> Hiring a car (about {gbp(price.car_day)} a day)</label>}
            </div>
            {h.driving && <Stepper label="Driving a day" hint="Average over the whole stay" value={h.kmPerDay} unit="km" onChange={set('kmPerDay')} min={0} max={500} step={10} />}
          </div>
        </div>

        <aside className="space-y-6">
          <div className="card">
            <div className="flex items-center justify-between">
              <p className="font-bold">{trip ? trip.name : 'At home'} · {per}</p>
              <Seg value={view} onChange={setView} options={[{ value: 'week', label: 'Week' }, { value: 'whole', label: trip ? 'Whole trip' : 'Month' }]} />
            </div>
            <p className="mt-3 text-4xl font-extrabold">{gbp(total)}</p>
            <p className="text-sm text-muted">About {gbp(total / days)} a day for {h.people} {h.people === 1 ? 'person' : 'people'}</p>
            <ul className="mt-4 space-y-3 text-sm">
              {lines.map((l) => (
                <li key={l.category}><div className="flex justify-between font-semibold"><span>{l.category}</span><span>{gbp(l.amount)}</span></div><p className="text-xs text-muted">{l.how}</p></li>
              ))}
              {trip && (
                <li><div className="flex justify-between font-semibold"><span>Flights</span><span>{view === 'whole' ? gbp(flightCost) : '–'}</span></div>
                  <p className="text-xs text-muted">{flights.length ? `${flights.length} flight${flights.length > 1 ? 's' : ''} from Trips & stays` : 'No flights added for this trip yet'}{view === 'week' ? ' · shown in the whole-trip view' : ''}</p></li>
              )}
            </ul>
            {trip ? (
              <button className="btn-primary mt-5 w-full" onClick={saveTripBudget}>{saved.length ? 'Update the trip budget' : 'Save as the trip budget'}</button>
            ) : (
              <button className="btn-primary mt-5 w-full" onClick={saveEveryday}>Use as our monthly everyday budget</button>
            )}
            {msg && <p className="mt-2 text-sm font-semibold text-teal">{msg}</p>}
          </div>

          <div className="card">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Autopilot</h2>
              <button role="switch" aria-checked={settings.autopilot} onClick={async () => { await supabase.from('settings').update({ autopilot: !settings.autopilot }).eq('id', 1); await reload() }}
                className={`relative h-7 w-12 rounded-full transition ${settings.autopilot ? 'bg-rose' : 'bg-[#dddddd]'}`}>
                <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition ${settings.autopilot ? 'left-6' : 'left-1'}`} />
              </button>
            </div>
            <p className="mt-2 text-sm text-muted">When a trip starts, the app knows where you are from your calendar, uses local prices and your answers above to set the budget, then works out each day's allowance from what's left and nudges you if you drift.</p>
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
              <li>Trips without a saved budget get one worked out automatically.</li>
              <li>Each day's allowance = budget left ÷ days left.</li>
              <li>Overspend one day and the next days shrink a little.</li>
            </ul>
          </div>
        </aside>
      </div>
      {editPrices && <PriceEditor price={price} onClose={() => setEditPrices(false)} />}
    </div>
  )
}
