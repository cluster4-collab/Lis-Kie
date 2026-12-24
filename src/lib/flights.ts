import { AIRPORTS, type AirportRow } from './airports'
import type { FlightPrefs, Trip } from './types'

// Works out which flight each trip needs, and puts the options in the order Lis and Kie would choose.

export interface FlightLeg {
  from: string; fromName: string; dep: string; to: string; toName: string; arr: string; mins: number
  airline: string; logo: string | null; flight: string; plane: string | null; cabin: string | null
  legroom: number | null; late: boolean
}
export interface Layover { mins: number; code: string; name: string; overnight: boolean }
export interface FlightOption {
  id: string; cabin: 'economy' | 'premium'; price: number; mins: number; token: string | null
  legs: FlightLeg[]; layovers: Layover[]
}
export interface FlightSearch {
  trip_id: string; depart_date: string; from_codes: string[]; to_codes: string[]; adults: number; searched_at: string
  results: {
    options: FlightOption[]; long_haul: boolean; premium_failed: boolean
    nearby: { date: string; price: number }[]; nearby_route: [string, string]; nearby_direct: boolean
    level: string | null; typical: [number, number] | null; google_url: string | null; searches_left: number | null
  }
}
export interface FlightPlan {
  trip_id: string; from_codes: string[]; to_codes: string[]; from_custom: boolean; to_custom: boolean
  depart_date: string; adults: number; auto: boolean
}
export interface Offer {
  seller: string; airline: boolean; price: number | null; fare: string | null; extras: string[]
  url: string | null; post: string | null; phone: string | null
}

export const DEFAULT_PREFS: Required<FlightPrefs> = { long_hours: 6, min_layover: 60, weekly: true }
export const HORIZON_DAYS = 330

// ---- Airports for a place ----

const byCode = new Map<string, AirportRow>(AIRPORTS.map((a) => [a[0], a]))
export const airportLabel = (code: string) => { const a = byCode.get(code); return !a ? code : a[2].toLowerCase().startsWith(a[1].toLowerCase()) ? a[2] : `${a[1]} ${a[2]}` }
export const airportTown = (code: string) => byCode.get(code)?.[1] ?? code
export const airportCountry = (code: string) => { const c = byCode.get(code)?.[3]; return c ? new Intl.DisplayNames(['en-GB'], { type: 'region' }).of(c) ?? c : code }
export const isAirport = (code: string) => byCode.has(code)

// Places that aren't named after their airport. First match wins; the first airport listed is the main one.
const PLACES: [RegExp, string][] = [
  [/cotswold|cheltenham|cirencester|chipping|stow.on|bourton|burford|oxford/, 'LHR LGW BHX BRS'],
  [/cornwall|newquay/, 'NQY EXT BRS'], [/devon|exeter/, 'EXT BRS'], [/lake district|cumbria/, 'MAN NCL'], [/scottish highlands|isle of skye/, 'INV GLA EDI'],
  [/paphos|pafos/, 'PFO LCA'], [/cyprus|limassol|nicosia|larnaca|ayia napa|protaras/, 'LCA PFO'],
  [/hermanus|franschhoek|stellenbosch|paarl|cape town|somerset west|langebaan|paternoster/, 'CPT'],
  [/mossel bay|brak rivier|knysna|wilderness|\bgeorge\b|garden route|plettenberg/, 'GRJ CPT'],
  [/kruger|hoedspruit|sabi/, 'MQP HDS JNB'], [/johannesburg|pretoria/, 'JNB'], [/durban|umhlanga|ballito/, 'DUR'],
  [/kyoto|osaka|nara\b/, 'KIX ITM'], [/hokkaido|niseko|sapporo/, 'CTS'], [/okinawa/, 'OKA'], [/japan|tokyo|hakone/, 'HND NRT'],
  [/maui/, 'OGG'], [/kauai/, 'LIH'], [/big island|kona\b/, 'KOA ITO'], [/hawaii|oahu|honolulu|waikiki/, 'HNL OGG'],
  [/south carolina|charlest?on|charlestown|kiawah|folly beach|isle of palms/, 'CHS'], [/hilton head|savannah/, 'SAV HHH'],
  [/new york|manhattan|brooklyn/, 'JFK EWR LGA'], [/florida keys|miami/, 'MIA FLL'], [/san francisco|napa/, 'SFO OAK SJC'], [/los angeles|malibu/, 'LAX'], [/washington/, 'IAD DCA BWI'],
  [/algarve/, 'FAO'], [/madeira/, 'FNC'], [/lisbon|portugal/, 'LIS'], [/mallorca|majorca/, 'PMI'], [/menorca/, 'MAH'], [/tenerife/, 'TFS TFN'], [/lanzarote/, 'ACE'], [/andalusia|marbella|costa del sol/, 'AGP'],
  [/tuscany/, 'PSA FLR'], [/amalfi|sorrento|capri|positano/, 'NAP'], [/sicily/, 'CTA PMO'], [/sardinia/, 'OLB CAG AHO'], [/lake como|milan/, 'MXP LIN BGY'], [/rome/, 'FCO CIA'], [/venice/, 'VCE TSF'],
  [/crete/, 'HER CHQ'], [/santorini/, 'JTR'], [/mykonos/, 'JMK'], [/corfu/, 'CFU'], [/rhodes/, 'RHO'], [/zakynthos|zante/, 'ZTH'], [/kefalonia/, 'EFL'], [/greece|athens/, 'ATH'],
  [/provence|cote d.azur|riviera/, 'NCE MRS'], [/paris/, 'CDG ORY'], [/iceland|reykjavik/, 'KEF'], [/malta/, 'MLA'],
  [/bali|ubud|canggu/, 'DPS'], [/koh samui/, 'USM'], [/phuket/, 'HKT'], [/bangkok|thailand/, 'BKK DMK'], [/maldives/, 'MLE'], [/mauritius/, 'MRU'], [/seychelles/, 'SEZ'], [/zanzibar/, 'ZNZ'], [/sri lanka/, 'CMB'], [/singapore/, 'SIN'], [/dubai/, 'DXB'],
  [/tulum|cancun|playa del carmen/, 'CUN'], [/cabo\b|los cabos/, 'SJD'], [/barbados/, 'BGI'], [/antigua/, 'ANU'], [/st\.? lucia|saint lucia/, 'UVF'],
  [/london/, 'LHR LGW STN LCY LTN'],
]

/** Best guess at the airports for a trip. Empty when we don't know, so the app asks. */
export function airportsFor(trip: Pick<Trip, 'name' | 'place'>): string[] {
  for (const text of [trip.place.toLowerCase(), trip.name.toLowerCase()]) {
    const hit = PLACES.find(([re]) => re.test(text))
    if (hit) return hit[1].split(' ').filter(isAirport)
    const words = text.split(/[,&/]| and /).map((s) => s.trim()).filter(Boolean)
    const towns = AIRPORTS.filter((a) => words.includes(a[1].toLowerCase()))
    if (towns.length) {
      // The same town name can exist in several countries: keep the first one's country, favouring the UK.
      const country = (towns.find((a) => a[3] === 'GB') ?? towns[0]!)[3]
      return towns.filter((a) => a[3] === country).map((a) => a[0]).slice(0, 5)
    }
  }
  return []
}

function km(a: AirportRow, b: AirportRow) {
  const r = Math.PI / 180
  const h = Math.sin(((b[4] - a[4]) * r) / 2) ** 2 + Math.cos(a[4] * r) * Math.cos(b[4] * r) * Math.sin(((b[5] - a[5]) * r) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
}

export type Hop = 'fly' | 'domestic'

/**
 * Lis and Kie don't fly within a country, so a move inside one needs no flight. The exception is a
 * distance nobody would drive, such as Hawaii to South Carolina.
 */
export function hopType(from: string[], to: string[]): Hop {
  const a = byCode.get(from[0] ?? ''), b = byCode.get(to[0] ?? '')
  return a && b && a[3] === b[3] && km(a, b) < 2500 ? 'domestic' : 'fly'
}

/** The stop before this one: there's no home base, so that's simply the trip that starts before it. */
export function previousTrip(trip: Trip, trips: Trip[]): Trip | null {
  return trips.filter((t) => t.id !== trip.id && t.start_date < trip.start_date).sort((a, b) => a.start_date.localeCompare(b.start_date)).at(-1) ?? null
}

/** The flight a trip needs, keeping any airports chosen by hand. */
export function planFor(trip: Trip, trips: Trip[], saved?: FlightPlan): FlightPlan {
  const prev = previousTrip(trip, trips)
  const from_codes = saved?.from_custom ? saved.from_codes : prev ? airportsFor(prev) : []
  const to_codes = saved?.to_custom ? saved.to_codes : airportsFor(trip)
  return {
    trip_id: trip.id, from_codes, to_codes, from_custom: !!saved?.from_custom, to_custom: !!saved?.to_custom,
    depart_date: trip.start_date, adults: Math.min(9, Math.max(1, trip.people)), auto: hopType(from_codes, to_codes) === 'fly',
  }
}

const PLAN_KEYS = ['from_codes', 'to_codes', 'from_custom', 'to_custom', 'depart_date', 'adults', 'auto'] as const
export const samePlan = (a: FlightPlan, b?: FlightPlan) => !!b && PLAN_KEYS.every((k) => String(a[k]) === String(b[k]))
export const matchesPlan = (s: FlightSearch, p: FlightPlan) => String(s.from_codes) === String(p.from_codes) && String(s.to_codes) === String(p.to_codes) && s.adults === p.adults

// ---- Ranking ----

export const waitOf = (o: FlightOption) => o.layovers.reduce((s, l) => s + l.mins, 0)
export const isDirect = (o: FlightOption) => o.legs.length === 1
/** The tightest seat on the journey. Null when any leg's seat pitch is unknown. */
export const pitchOf = (o: FlightOption) => (o.legs.every((l) => l.legroom) ? Math.min(...o.legs.map((l) => l.legroom!)) : null)
export const isTight = (o: FlightOption, min: number) => o.layovers.some((l) => l.mins < min)
export const changesAirport = (o: FlightOption) => o.legs.some((l, i) => i > 0 && l.from !== o.legs[i - 1]!.to)

/**
 * Lower is better. Direct always beats a connection. Among direct flights, price per person is traded
 * against legroom (£8 an inch) and a habit of running late. Among connections each stop, then the
 * waiting time (60p a minute), weighs in too, and connections that are too tight drop to the bottom.
 */
export function score(o: FlightOption, adults: number, prefs: Required<FlightPrefs>): number {
  const pp = o.price / adults
  let s = pp - ((pitchOf(o) ?? 30) - 30) * 8 + o.legs.filter((l) => l.late).length * 20
  if (!isDirect(o)) s += 1e6 * o.layovers.length + waitOf(o) * 0.6 + (o.layovers.some((l) => l.overnight) ? 150 : 0) + (changesAirport(o) ? 400 : 0) + (isTight(o, prefs.min_layover) ? 600 : 0)
  return s
}

export type Badge = 'Best for you' | 'Cheapest' | 'Quickest' | 'Most legroom'

export function rank(options: FlightOption[], adults: number, prefs: Required<FlightPrefs>) {
  const sorted = [...options].sort((a, b) => score(a, adults, prefs) - score(b, adults, prefs))
  const badges = new Map<string, Badge[]>()
  const give = (o: FlightOption | undefined, b: Badge) => o && badges.set(o.id, [...(badges.get(o.id) ?? []), b])
  if (sorted.length) {
    give(sorted[0], 'Best for you')
    give([...sorted].sort((a, b) => a.price - b.price)[0], 'Cheapest')
    give([...sorted].sort((a, b) => a.mins - b.mins)[0], 'Quickest')
    const pitches = sorted.map((o) => pitchOf(o) ?? 0)
    const top = Math.max(...pitches)
    if (top > Math.min(...pitches.filter(Boolean))) give(sorted[pitches.indexOf(top)], 'Most legroom')
  }
  return { sorted, badges }
}

// ---- What to ask for when booking ----

// Names airlines use for their roomier economy seats. Anything not listed gets the plain wording.
const ROOMY: Record<string, string> = {
  VS: 'Economy Delight (up to 34 in) or an exit row', BA: 'an extra legroom or exit row seat', UA: 'Economy Plus or an exit row', DL: 'Delta Comfort or an exit row',
  AA: 'Main Cabin Extra or an exit row', HA: 'Extra Comfort or an exit row',
}
const PREMIUM: Record<string, string> = { VS: 'Premium', BA: 'World Traveller Plus', UA: 'Premium Plus', KL: 'Premium Comfort' }

const carrier = (l: FlightLeg) => l.flight.split(' ')[0] ?? ''
export const cabinName = (o: FlightOption) => (o.cabin === 'premium' ? PREMIUM[carrier(o.legs[0]!)] ?? 'Premium economy' : 'Economy')
export function seatTip(o: FlightOption): string {
  if (o.cabin === 'premium') return 'Bigger seat included. The front row or an exit row, if there is one, gives the most room.'
  const names = Array.from(new Set(o.legs.map((l) => ROOMY[carrier(l)] ?? 'an extra legroom or exit row seat')))
  return `Ask for ${names.join(', then ')}.`
}

// ---- Times ----

export const clock = (t: string) => t.slice(11, 16)
export const day = (t: string) => t.slice(0, 10)
export const hm = (mins: number) => `${Math.floor(mins / 60)}h${mins % 60 ? ` ${mins % 60}m` : ''}`
export const daysOver = (o: FlightOption) => Math.round((Date.parse(day(o.legs.at(-1)!.arr)) - Date.parse(day(o.legs[0]!.dep))) / 86400000)

export const hasLegroom = (o: Offer) => o.extras.some((x) => /extra legroom/i.test(x))
/** Fares that suit the flight first: extra legroom in economy, the premium seat in premium. Then airline direct, then price. */
export function sortOffers(offers: Offer[], cabin: FlightOption['cabin']): Offer[] {
  const other = (o: Offer) => o.extras.some((x) => /lie-?flat|business|first class|suite/i.test(x))
  const fits = (o: Offer) => !other(o) && (cabin === 'premium' ? o.extras.some((x) => /premium seat/i.test(x)) : hasLegroom(o))
  // An economy fare listed under a premium flight (or the reverse) isn't what was picked, so it goes last.
  const off = (o: Offer) => other(o) || (cabin === 'premium' ? hasLegroom(o) : o.extras.some((x) => /premium seat/i.test(x)))
  const tier = (o: Offer) => (off(o) ? 3 : fits(o) ? 0 : o.airline ? 1 : 2)
  return [...offers].sort((a, b) => tier(a) - tier(b) || (a.price ?? 1e9) - (b.price ?? 1e9))
}

/** Google hands sellers' links over as a form to post. Returns its fields, or null if it isn't one we trust. */
export function offerForm(o: Offer): { url: string; fields: [string, string][] } | null {
  if (!o.url || !o.post) return null
  try { const u = new URL(o.url); if (u.protocol !== 'https:' || u.hostname !== 'www.google.com') return null } catch { return null }
  const dec = (s: string) => { try { return decodeURIComponent(s) } catch { return s } }
  return { url: o.url, fields: o.post.split('&').map((p) => { const i = p.indexOf('='); return i < 0 ? [p, ''] : [dec(p.slice(0, i)), dec(p.slice(i + 1))] }) }
}
