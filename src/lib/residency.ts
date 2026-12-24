import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns'
import type { Trip } from './types'
import { guessPriceKey } from './prices'

// Where each day is spent, for the UK day count and the 90-in-180 rules.
// Rules as of Dec 2026 (guide only):
// - Schengen: UK citizens may stay 90 days in any rolling 180 days, across all Schengen countries together.
// - Cyprus is in the EU but not yet in Schengen, so it runs its own separate 90-in-180 count.
//   It is expected to join Schengen in 2027 (target 1 July 2027, not yet confirmed).
// - Any part of a day in the country counts as a full day, arrival and departure days included.

export type Zone = 'uk' | 'schengen' | 'cyprus' | 'ireland' | 'south-africa' | 'usa' | 'other' | 'unplanned'

export const ZONE_LABEL: Record<Zone, string> = {
  uk: 'United Kingdom',
  schengen: 'Schengen area',
  cyprus: 'Cyprus',
  ireland: 'Ireland',
  'south-africa': 'South Africa',
  usa: 'United States',
  other: 'Elsewhere',
  unplanned: 'Not planned yet',
}

export const ZONE_OPTIONS: { value: Zone; label: string }[] = [
  { value: 'uk', label: 'United Kingdom' },
  { value: 'schengen', label: 'Schengen country' },
  { value: 'cyprus', label: 'Cyprus' },
  { value: 'ireland', label: 'Ireland' },
  { value: 'south-africa', label: 'South Africa' },
  { value: 'usa', label: 'United States' },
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
  return v === 'uk' || v === 'schengen' || v === 'cyprus' || v === 'ireland' || v === 'south-africa' || v === 'usa' || v === 'other'
}

/** The zone a trip counts in: the trip's own choice if set, otherwise worked out from its place. */
export function autoZone(trip: Pick<Trip, 'place' | 'name' | 'price_key'>): Zone {
  const key = trip.price_key || guessPriceKey(`${trip.place} ${trip.name}`)
  const text = `${trip.place} ${trip.name}`.toLowerCase()
  if (key?.startsWith('uk')) return 'uk'
  if (key === 'cyprus' || /cyprus|paphos|limassol|larnaca|nicosia|ayia napa|protaras/.test(text)) return 'cyprus'
  if (key === 'ireland') return 'ireland'
  if (key === 'south-africa' || /south africa|cape town|franschhoek|stellenbosch|mossel bay|johannesburg|durban|knysna|plettenberg|hermanus/.test(text)) return 'south-africa'
  if (key?.startsWith('usa') || /hawaii|maui|oahu|honolulu|kauai|united states|\busa\b|new york|california|florida|los angeles|san francisco|las vegas|miami|alaska|colorado|texas|boston|chicago|seattle/.test(text)) return 'usa'
  if (key && SCHENGEN_KEYS.has(key)) return 'schengen'
  if (SCHENGEN_WORDS.some((w) => text.includes(w))) return 'schengen'
  if (!key && /england|scotland|wales|uk\b|united kingdom|london|cotswold/.test(text)) return 'uk'
  return 'other'
}

export function tripZone(trip: Trip): Zone {
  return isZone(trip.country) ? trip.country : autoZone(trip)
}


/** A single country for the trip, for "days in any one country" counts. */
export function tripCountry(trip: Trip): string {
  const z = tripZone(trip)
  if (z === 'uk' || z === 'cyprus' || z === 'ireland' || z === 'south-africa' || z === 'usa') return z
  const key = trip.price_key || guessPriceKey(`${trip.place} ${trip.name}`)
  if (key?.startsWith('usa')) return 'usa'
  return key ?? `place:${trip.place.trim().toLowerCase()}`
}


export interface DayRecord {
  date: string
  zones: Set<Zone>
  countries: Set<string>
  trips: Trip[]
  /** No trip covers this day, so we don't know where you are. */
  unplanned: boolean
}

export interface Options {
  /** If set, Cyprus days on or after this date count as Schengen days (Cyprus joining Schengen). */
  cyprusSchengenFrom: string | null
}

const iso = (d: Date) => format(d, 'yyyy-MM-dd')

/** One record per day from `from` to `to`, inclusive. Days with no trip are marked unplanned (there's no home base). */
export function dayMap(trips: Trip[], from: string, to: string, opts: Options): DayRecord[] {
  const out: DayRecord[] = []
  const start = parseISO(from)
  const n = differenceInCalendarDays(parseISO(to), start)
  for (let i = 0; i <= n; i++) {
    const date = iso(addDays(start, i))
    const on = trips.filter((t) => t.start_date <= date && t.end_date >= date)
    const zones = new Set<Zone>()
    const countries = new Set<string>(on.length ? on.map(tripCountry) : ['unplanned'])
    for (const t of on) {
      let z = tripZone(t)
      if (z === 'cyprus' && opts.cyprusSchengenFrom && date >= opts.cyprusSchengenFrom) z = 'schengen'
      zones.add(z)
    }
    if (!on.length) zones.add('unplanned')
    out.push({ date, zones, countries, trips: on, unplanned: !on.length })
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

export function countryDays(days: DayRecord[], country: string, from: string, to: string): number {
  return days.filter((d) => d.date >= from && d.date <= to && d.countries.has(country)).length
}

/** The country, other than `except`, with the most days in the range. */
export function busiestOther(days: DayRecord[], except: string, from: string, to: string): { country: string; days: number } | null {
  const tally = new Map<string, number>()
  for (const d of days) if (d.date >= from && d.date <= to) for (const c of d.countries) if (c !== except && c !== 'unplanned') tally.set(c, (tally.get(c) ?? 0) + 1)
  let best: { country: string; days: number } | null = null
  for (const [country, n] of tally) if (!best || n > best.days) best = { country, days: n }
  return best
}

/** UK tax year starting 6 April of `year`. */
export function ukTaxYear(year: number): [string, string, string] {
  return [`${year}-04-06`, `${year + 1}-04-05`, `${year}/${String(year + 1).slice(2)}`]
}

/** South African tax year ending in February of `endYear` (1 March to end of February). */
export function zaTaxYear(endYear: number): [string, string, string] {
  const leap = (endYear % 4 === 0 && endYear % 100 !== 0) || endYear % 400 === 0
  return [`${endYear - 1}-03-01`, `${endYear}-02-${leap ? 29 : 28}`, `${endYear - 1}/${String(endYear).slice(2)}`]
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

// ---- United States: ESTA / Visa Waiver Program ----
// Up to 90 days per visit. A short trip to Canada, Mexico or a nearby island does not reset the clock:
// you're readmitted for the rest of the original 90 days, and the whole time, side trip included, counts.

const ADJACENT = /canada|mexico|bahamas|bermuda|caribbean|jamaica|barbados|cuba|dominican|puerto plata|cancun|tulum|cabo|turks|caicos|cayman|aruba|antigua|st lucia|saint lucia|grenada|trinidad|tobago|martinique|guadeloupe|st kitts|anguilla|virgin islands|bvi|st barts|st martin|sint maarten|curacao|bonaire/

export function isAdjacentToUS(trip: Trip): boolean {
  const key = trip.price_key ?? ''
  return key === 'canada' || key === 'mexico' || ADJACENT.test(`${trip.place} ${trip.name}`.toLowerCase())
}

export interface UsVisit {
  entry: string
  /** Last day in the US on this visit. */
  exit: string
  /** Days from first entry to last US day, side trips to Canada, Mexico or nearby islands included. */
  span: number
  usDays: number
  sideTrips: Trip[]
  trips: Trip[]
  status: Status
  /** The 90th day after entry: the latest date to leave. */
  leaveBy: string
}

export function usVisits(days: DayRecord[]): UsVisit[] {
  const out: UsVisit[] = []
  let cur: { start: number; last: number; us: number; side: Set<Trip>; trips: Set<Trip> } | null = null
  let gapAdjacent = true
  for (let i = 0; i < days.length; i++) {
    const d = days[i]!
    const inUs = d.zones.has('usa')
    if (inUs) {
      if (!cur || !gapAdjacent) {
        if (cur) out.push(finish(cur))
        cur = { start: i, last: i, us: 0, side: new Set(), trips: new Set() }
      }
      cur.last = i; cur.us++
      for (const t of d.trips) if (tripZone(t) === 'usa') cur.trips.add(t)
      gapAdjacent = true
    } else if (cur) {
      const adj = d.trips.length > 0 && d.trips.every(isAdjacentToUS)
      if (adj) d.trips.forEach((t) => cur!.side.add(t))
      else gapAdjacent = false
    }
  }
  if (cur) out.push(finish(cur))
  return out

  function finish(c: { start: number; last: number; us: number; side: Set<Trip>; trips: Set<Trip> }): UsVisit {
    const span = c.last - c.start + 1
    const entry = days[c.start]!.date
    const sideTrips = [...c.side].filter((t) => t.start_date <= days[c.last]!.date)
    return {
      entry, exit: days[c.last]!.date, span, usDays: c.us, sideTrips, trips: [...c.trips],
      status: statusOf(span), leaveBy: days[Math.min(days.length - 1, c.start + LIMIT - 1)]!.date,
    }
  }
}

/** Most US days in any 365-day window that ends inside the range. */
export function usDaysPerYearPeak(days: DayRecord[], from: string, to: string): { days: number; end: string } {
  let sum = 0, best = { days: 0, end: from }
  for (let i = 0; i < days.length; i++) {
    sum += days[i]!.zones.has('usa') ? 1 : 0
    if (i >= 365) sum -= days[i - 365]!.zones.has('usa') ? 1 : 0
    const date = days[i]!.date
    if (date >= from && date <= to && sum > best.days) best = { days: sum, end: date }
  }
  return best
}
