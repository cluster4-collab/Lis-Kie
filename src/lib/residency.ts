import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns'
import type { Settings, Trip } from './types'
import { guessPriceKey } from './prices'

// Where each day is spent, for the UK day count and the 90-in-180 rules.
// Rules as of Dec 2026 (guide only):
// - Schengen: UK citizens may stay 90 days in any rolling 180 days, across all Schengen countries together.
// - Cyprus is in the EU but not yet in Schengen, so it runs its own separate 90-in-180 count.
//   It is expected to join Schengen in 2027 (target 1 July 2027, not yet confirmed).
// - Any part of a day in the country counts as a full day, arrival and departure days included.

export type Zone = 'uk' | 'schengen' | 'cyprus' | 'ireland' | 'other'

export const ZONE_LABEL: Record<Zone, string> = {
  uk: 'United Kingdom',
  schengen: 'Schengen area',
  cyprus: 'Cyprus',
  ireland: 'Ireland',
  other: 'Elsewhere',
}

export const ZONE_OPTIONS: { value: Zone; label: string }[] = [
  { value: 'uk', label: 'United Kingdom' },
  { value: 'schengen', label: 'Schengen country' },
  { value: 'cyprus', label: 'Cyprus' },
  { value: 'ireland', label: 'Ireland' },
  { value: 'other', label: 'Somewhere else' },
]

const SCHENGEN_KEYS = new Set([
  'portugal', 'spain', 'france', 'italy', 'greece', 'netherlands', 'belgium', 'germany', 'austria', 'switzerland',
  'denmark', 'sweden', 'norway', 'iceland', 'czechia', 'poland', 'hungary', 'croatia', 'malta',
])

const SCHENGEN_WORDS = [
  'austria', 'belgium', 'bulgaria', 'croatia', 'czech', 'denmark', 'estonia', 'finland', 'france', 'germany',
  'greece', 'hungary', 'iceland', 'italy', 'latvia', 'liechtenstein', 'lithuania', 'luxembourg', 'malta',
  'netherlands', 'norway', 'poland', 'portugal', 'romania', 'slovakia', 'slovenia', 'spain', 'sweden', 'switzerland',
  'crete', 'santorini', 'mykonos', 'corfu', 'sicily', 'sardinia', 'tuscany', 'provence', 'ibiza', 'menorca',
  'tenerife', 'lanzarote', 'canary', 'azores', 'brussels', 'bruges', 'tallinn', 'riga', 'vilnius', 'helsinki',
  'ljubljana', 'bratislava', 'sofia', 'bucharest', 'luxembourg',
]

export function isZone(v: string | null | undefined): v is Zone {
  return v === 'uk' || v === 'schengen' || v === 'cyprus' || v === 'ireland' || v === 'other'
}

/** The zone a trip counts in: the trip's own choice if set, otherwise worked out from its place. */
export function autoZone(trip: Pick<Trip, 'place' | 'name' | 'price_key'>): Zone {
  const key = trip.price_key || guessPriceKey(`${trip.place} ${trip.name}`)
  const text = `${trip.place} ${trip.name}`.toLowerCase()
  if (key?.startsWith('uk')) return 'uk'
  if (key === 'cyprus' || /cyprus|paphos|limassol|larnaca|nicosia|ayia napa|protaras/.test(text)) return 'cyprus'
  if (key === 'ireland') return 'ireland'
  if (key && SCHENGEN_KEYS.has(key)) return 'schengen'
  if (SCHENGEN_WORDS.some((w) => text.includes(w))) return 'schengen'
  if (!key && /england|scotland|wales|uk\b|united kingdom|london|cotswold/.test(text)) return 'uk'
  return 'other'
}

export function tripZone(trip: Trip): Zone {
  return isZone(trip.country) ? trip.country : autoZone(trip)
}

export function homeZone(settings: Settings): Zone {
  const key = settings.home_price_key
  if (!key || key.startsWith('uk')) return 'uk'
  if (key === 'cyprus') return 'cyprus'
  if (key === 'ireland') return 'ireland'
  return SCHENGEN_KEYS.has(key) ? 'schengen' : 'other'
}

export interface DayRecord {
  date: string
  zones: Set<Zone>
  trips: Trip[]
  home: boolean
}

export interface Options {
  /** If set, Cyprus days on or after this date count as Schengen days (Cyprus joining Schengen). */
  cyprusSchengenFrom: string | null
}

const iso = (d: Date) => format(d, 'yyyy-MM-dd')

/** One record per day from `from` to `to`, inclusive. Days with no trip are spent at home. */
export function dayMap(trips: Trip[], settings: Settings, from: string, to: string, opts: Options): DayRecord[] {
  const home = homeZone(settings)
  const out: DayRecord[] = []
  const start = parseISO(from)
  const n = differenceInCalendarDays(parseISO(to), start)
  for (let i = 0; i <= n; i++) {
    const date = iso(addDays(start, i))
    const on = trips.filter((t) => t.start_date <= date && t.end_date >= date)
    const zones = new Set<Zone>()
    for (const t of on) {
      let z = tripZone(t)
      if (z === 'cyprus' && opts.cyprusSchengenFrom && date >= opts.cyprusSchengenFrom) z = 'schengen'
      zones.add(z)
    }
    if (!on.length) zones.add(home)
    out.push({ date, zones, trips: on, home: !on.length })
  }
  return out
}

export const LIMIT = 90
export const WINDOW = 180
export const CLOSE_AT = 75

export type Status = 'fine' | 'close' | 'over'

export function statusOf(days: number): Status {
  return days > LIMIT ? 'over' : days >= CLOSE_AT ? 'close' : 'fine'
}

export interface RollingPoint { date: string; used: number }

/** For each day, how many of the last 180 days (that day included) were spent in the zone. */
export function rolling(days: DayRecord[], zone: Zone): RollingPoint[] {
  const flags = days.map((d) => (d.zones.has(zone) ? 1 : 0))
  const out: RollingPoint[] = []
  let sum = 0
  for (let i = 0; i < days.length; i++) {
    sum += flags[i]!
    if (i >= WINDOW) sum -= flags[i - WINDOW]!
    out.push({ date: days[i]!.date, used: sum })
  }
  return out
}

export interface StayCheck {
  trip: Trip
  zone: Zone
  days: number
  peak: number
  peakDate: string
  firstOver: string | null
  status: Status
}

/** How each stay in a 90/180 zone uses the allowance, and when (if ever) it would tip over. */
export function stayChecks(trips: Trip[], days: DayRecord[], zone: Zone): StayCheck[] {
  const r = rolling(days, zone)
  const idx = new Map(r.map((p, i) => [p.date, i]))
  const out: StayCheck[] = []
  for (const t of trips) {
    const inZone = days.filter((d) => d.trips.includes(t) && d.zones.has(zone))
    if (!inZone.length) continue
    let peak = 0, peakDate = inZone[0]!.date, firstOver: string | null = null
    for (const d of inZone) {
      const p = r[idx.get(d.date)!]!
      if (p.used > peak) { peak = p.used; peakDate = d.date }
      if (!firstOver && p.used > LIMIT) firstOver = d.date
    }
    out.push({ trip: t, zone, days: inZone.length, peak, peakDate, firstOver, status: statusOf(peak) })
  }
  return out
}

/** Days in the zone within a date range (inclusive). */
export function countIn(days: DayRecord[], zone: Zone, from: string, to: string): number {
  return days.filter((d) => d.date >= from && d.date <= to && d.zones.has(zone)).length
}

/** UK tax year containing the date: 6 April to 5 April. Returns [start, end, label]. */
export function taxYearOf(date: string): [string, string, string] {
  const y = Number(date.slice(0, 4))
  const startYear = date.slice(5) >= '04-06' ? y : y - 1
  return [`${startYear}-04-06`, `${startYear + 1}-04-05`, `${startYear}/${String(startYear + 1).slice(2)}`]
}

/**
 * The earliest day, on or after `from`, you could arrive for a stay of `length` days in the zone
 * without going over, keeping every other day as planned. `skip` days are left out (the stay being moved).
 */
export function earliestFit(days: DayRecord[], zone: Zone, from: string, length: number, skip: (d: DayRecord) => boolean): string | null {
  if (length > LIMIT) return null
  const flags = days.map((d) => (d.zones.has(zone) && !skip(d) ? 1 : 0))
  const pre = [0]
  for (const f of flags) pre.push(pre.at(-1)! + f)
  const base = (e: number) => pre[e + 1]! - pre[Math.max(0, e - WINDOW + 1)]!
  const start = days.findIndex((d) => d.date >= from)
  if (start < 0) return null
  for (let s = start; s + length <= days.length; s++) {
    let ok = true
    for (let e = s; e < Math.min(days.length, s + length - 1 + WINDOW); e++) {
      const lo = Math.max(s, e - WINDOW + 1), hi = Math.min(s + length - 1, e)
      const added = Math.max(0, hi - lo + 1) - (pre[hi + 1]! - pre[lo]!) // stay days not already counted
      if (base(e) + added > LIMIT) { ok = false; break }
    }
    if (ok) return days[s]!.date
  }
  return null
}
