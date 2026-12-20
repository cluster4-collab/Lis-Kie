import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { Booking, CalEvent, Expense, Member, PriceSet, Settings, Trip, TripBudget } from './types'
import { mergePrices } from './prices'
import { todayISO } from './format'

interface Data {
  session: Session
  me: Member | null
  members: Member[]
  trips: Trip[]
  bookings: Booking[]
  expenses: Expense[]
  events: CalEvent[]
  budgets: TripBudget[]
  settings: Settings
  prices: PriceSet[]
  loading: boolean
  error: string | null
  reload: () => Promise<void>
  /** Insert, update or delete, then reload. Throws on error. */
  save: <T extends object>(table: string, row: T & { id?: string }) => Promise<void>
  remove: (table: string, id: string) => Promise<void>
  priceFor: (key: string | null | undefined) => PriceSet
  currentTrip: Trip | null
}

const Ctx = createContext<Data | null>(null)

export function useData() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useData outside provider')
  return v
}

const DEFAULT_SETTINGS: Settings = {
  id: 1, home_place: '', home_price_key: null, everyday_budget: null, annual_travel_budget: null,
  dinners_per_week: 3, lunches_per_week: 2, coffees_per_day: 1, drinks_per_week: 2, dining_style: 1, km_per_day: 60, autopilot: true, annual_stay_budget: null, annual_flight_budget: null, annual_meals_budget: null, annual_misc_budget: null, residency: { cy_resident: true },
}

const num = <T,>(rows: T[] | null, keys: (keyof T)[]) =>
  (rows ?? []).map((r) => {
    const o = { ...r } as Record<string, unknown>
    for (const k of keys) if (o[k as string] != null) o[k as string] = Number(o[k as string])
    return o as T
  })

export function DataProvider({ session, children }: { session: Session; children: ReactNode }) {
  const [state, setState] = useState({
    members: [] as Member[], trips: [] as Trip[], bookings: [] as Booking[], expenses: [] as Expense[],
    events: [] as CalEvent[], budgets: [] as TripBudget[], settings: DEFAULT_SETTINGS, cached: [] as PriceSet[],
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    const [m, t, b, e, ev, bu, s, p] = await Promise.all([
      supabase.from('members').select('*').order('created_at'),
      supabase.from('trips').select('*').order('start_date'),
      supabase.from('bookings').select('*').order('start_date'),
      supabase.from('expenses').select('*').order('spent_on', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('events').select('*').order('event_date'),
      supabase.from('trip_budgets').select('*'),
      supabase.from('settings').select('*').eq('id', 1).maybeSingle(),
      supabase.from('price_cache').select('*'),
    ])
    const err = [m, t, b, e, ev, bu, s, p].find((r) => r.error)?.error
    setError(err ? err.message : null)
    const tripsSorted: Trip[] = [...(t.data ?? [])].sort((a: Trip, b: Trip) => a.start_date.localeCompare(b.start_date) || a.end_date.localeCompare(b.end_date))
    // There's no home base: spending on a day that falls inside a trip belongs to that trip.
    const tripOn = (day: string) => tripsSorted.filter((x) => x.start_date <= day && x.end_date >= day).at(-1)?.id ?? null
    setState({
      members: m.data ?? [],
      trips: tripsSorted,
      bookings: num<Booking>(b.data, ['cost', 'due_amount']),
      expenses: num<Expense>(e.data, ['amount', 'original_amount']).map((x) => (x.trip_id || x.category === 'Settle up' ? x : { ...x, trip_id: tripOn(x.spent_on) })),
      events: num<CalEvent>(ev.data, ['amount']),
      budgets: num<TripBudget>(bu.data, ['amount']),
      settings: s.data ? num<Settings>([s.data], ['everyday_budget', 'annual_travel_budget', 'annual_stay_budget', 'annual_flight_budget', 'annual_meals_budget', 'annual_misc_budget', 'coffees_per_day'])[0]! : DEFAULT_SETTINGS,
      cached: num<PriceSet>(p.data, ['dinner', 'lunch', 'coffee', 'drink', 'groceries_week', 'fuel_litre', 'car_day']),
    })
    setLoading(false)
  }, [])

  useEffect(() => {
    reload()
    const ch = supabase
      .channel('all')
      .on('postgres_changes', { event: '*', schema: 'public' }, () => reload())
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [reload])

  const save = useCallback(async <T extends object>(table: string, row: T & { id?: string }) => {
    const { id, ...rest } = row as Record<string, unknown>
    const q = id
      ? supabase.from(table).update(rest).eq('id', id as string)
      : supabase.from(table).insert(rest)
    const { error } = await q
    if (error) throw new Error(error.message)
    await reload()
  }, [reload])

  const remove = useCallback(async (table: string, id: string) => {
    const { error } = await supabase.from(table).delete().eq('id', id)
    if (error) throw new Error(error.message)
    await reload()
  }, [reload])

  const value = useMemo<Data>(() => {
    const prices = mergePrices(state.cached)
    const fallback = prices.find((p) => p.key === 'uk')!
    const priceFor = (key: string | null | undefined) => prices.find((p) => p.key === key) ?? fallback
    const email = session.user.email?.toLowerCase()
    const me = state.members.find((x) => x.email.toLowerCase() === email) ?? null
    const today = todayISO()
    const currentTrip = state.trips.find((t) => t.start_date <= today && t.end_date >= today) ?? null
    return {
      session, me, members: state.members, trips: state.trips, bookings: state.bookings, expenses: state.expenses,
      events: state.events, budgets: state.budgets, settings: state.settings, prices, loading, error, reload, save, remove,
      priceFor, currentTrip,
    }
  }, [state, loading, error, reload, save, remove, session])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

/** The two people in the household, by display name, for "paid by" and settle up. */
export function usePeople() {
  const { members } = useData()
  const names = members.map((m) => m.display_name)
  if (names.length === 0) return ['Lis', 'Kie']
  if (names.length === 1) return [names[0]!, names[0] === 'Lis' ? 'Kie' : 'Lis']
  return names.slice(0, 2)
}
