import type { PriceSet, Settings, Trip } from './types'

// Typical local prices in GBP (mid-range, per person), as a starting point.
// They are rough reference figures, not live quotes: edit any place in Budget → Prices,
// and the app keeps your edited figures in the database.
type Row = [key: string, label: string, dinner: number, lunch: number, coffee: number, drink: number, groc: number, fuel: number, car: number]

const ROWS: Row[] = [
  ['uk-cotswolds', 'Cotswolds, UK', 34, 15, 3.6, 6.5, 62, 1.38, 45],
  ['uk-london', 'London, UK', 45, 18, 3.8, 7, 65, 1.45, 55],
  ['uk', 'United Kingdom', 35, 15, 3.6, 6, 60, 1.38, 40],
  ['ireland', 'Ireland', 40, 17, 3.6, 6.5, 60, 1.55, 45],
  ['portugal', 'Portugal', 25, 12, 1.2, 3, 42, 1.55, 30],
  ['spain', 'Spain', 27, 14, 1.8, 3.5, 45, 1.4, 32],
  ['france', 'France', 35, 17, 2.6, 5.5, 55, 1.6, 40],
  ['italy', 'Italy', 32, 15, 1.4, 5, 52, 1.65, 38],
  ['greece', 'Greece', 25, 12, 3.2, 4.5, 48, 1.62, 32],
  ['netherlands', 'Netherlands', 38, 18, 3.2, 5.5, 55, 1.8, 45],
  ['belgium', 'Belgium', 36, 17, 2.8, 4.5, 55, 1.55, 42],
  ['germany', 'Germany', 32, 15, 3, 4.5, 50, 1.55, 40],
  ['austria', 'Austria', 34, 16, 3.4, 4.8, 55, 1.45, 42],
  ['switzerland', 'Switzerland', 60, 28, 4.5, 7.5, 90, 1.65, 70],
  ['denmark', 'Denmark', 45, 20, 4.2, 6.5, 65, 1.65, 55],
  ['sweden', 'Sweden', 38, 15, 3.5, 6.5, 55, 1.45, 50],
  ['norway', 'Norway', 50, 22, 4.2, 9, 75, 1.7, 60],
  ['iceland', 'Iceland', 55, 25, 4.2, 10, 80, 1.85, 70],
  ['czechia', 'Czechia', 20, 10, 2.4, 2.2, 40, 1.35, 30],
  ['poland', 'Poland', 18, 9, 2.4, 2.4, 35, 1.3, 30],
  ['hungary', 'Hungary', 20, 10, 2, 2.4, 38, 1.4, 30],
  ['croatia', 'Croatia', 26, 13, 2, 3.2, 45, 1.3, 35],
  ['malta', 'Malta', 28, 13, 1.8, 3.5, 48, 1.15, 30],
  ['cyprus', 'Cyprus', 28, 13, 3.2, 4, 48, 1.2, 30],
  ['turkey', 'Turkey', 16, 7, 2.2, 3.5, 30, 1.1, 30],
  ['morocco', 'Morocco', 14, 6, 1.2, 3.5, 25, 1.1, 25],
  ['south-africa', 'South Africa', 18, 9, 1.6, 2.2, 35, 1.05, 25],
  ['kenya', 'Kenya', 18, 8, 2.2, 2.5, 40, 1.2, 45],
  ['mauritius', 'Mauritius', 22, 9, 2.2, 2.5, 45, 1.15, 35],
  ['uae', 'United Arab Emirates', 40, 15, 4, 9, 60, 0.6, 35],
  ['india', 'India', 10, 4, 1.8, 2.5, 20, 1, 30],
  ['sri-lanka', 'Sri Lanka', 10, 4, 1.5, 2, 25, 1.05, 35],
  ['thailand', 'Thailand', 13, 4, 1.8, 2.5, 30, 0.85, 25],
  ['vietnam', 'Vietnam', 10, 3, 1.4, 1.2, 25, 0.75, 35],
  ['indonesia', 'Indonesia (Bali)', 13, 4, 1.8, 2.5, 28, 0.55, 25],
  ['singapore', 'Singapore', 35, 8, 4, 9, 55, 2, 70],
  ['japan', 'Japan', 28, 9, 3.2, 4.5, 55, 1.1, 45],
  ['australia', 'Australia', 40, 16, 3, 6.5, 60, 1, 45],
  ['new-zealand', 'New Zealand', 38, 15, 2.8, 6, 58, 1.25, 45],
  ['usa', 'United States', 45, 18, 4, 6.5, 65, 0.8, 50],
  ['usa-nyc', 'New York, USA', 60, 22, 4.5, 8.5, 75, 0.85, 70],
  ['canada', 'Canada', 40, 16, 3.2, 6, 62, 0.95, 50],
  ['mexico', 'Mexico', 18, 7, 2, 2.5, 35, 1.05, 35],
  ['brazil', 'Brazil', 18, 7, 1.4, 2, 32, 1.05, 30],
  ['argentina', 'Argentina', 20, 9, 1.8, 2.5, 35, 0.9, 35],
]

export const REFERENCE_PRICES: PriceSet[] = ROWS.map(([key, label, dinner, lunch, coffee, drink, groc, fuel, car]) => ({
  key, label, dinner, lunch, coffee, drink, groceries_week: groc, fuel_litre: fuel, car_day: car, source: 'reference',
}))

export function mergePrices(cached: PriceSet[]): PriceSet[] {
  const map = new Map(REFERENCE_PRICES.map((p) => [p.key, p]))
  for (const c of cached) map.set(c.key, { ...map.get(c.key), ...c })
  return [...map.values()].sort((a, b) => a.label.localeCompare(b.label))
}

export function guessPriceKey(text: string): string | null {
  const t = text.toLowerCase()
  const aliases: Record<string, string> = {
    lisbon: 'portugal', porto: 'portugal', algarve: 'portugal', madeira: 'portugal',
    barcelona: 'spain', madrid: 'spain', seville: 'spain', mallorca: 'spain', 'cape town': 'south-africa',
    johannesburg: 'south-africa', tokyo: 'japan', kyoto: 'japan', osaka: 'japan', amsterdam: 'netherlands',
    paris: 'france', nice: 'france', rome: 'italy', florence: 'italy', venice: 'italy', athens: 'greece',
    berlin: 'germany', munich: 'germany', vienna: 'austria', zurich: 'switzerland', geneva: 'switzerland',
    copenhagen: 'denmark', stockholm: 'sweden', oslo: 'norway', reykjavik: 'iceland', prague: 'czechia',
    krakow: 'poland', budapest: 'hungary', dubrovnik: 'croatia', split: 'croatia', istanbul: 'turkey',
    marrakech: 'morocco', nairobi: 'kenya', dubai: 'uae', bangkok: 'thailand', phuket: 'thailand',
    hanoi: 'vietnam', bali: 'indonesia', sydney: 'australia', melbourne: 'australia', auckland: 'new-zealand',
    'new york': 'usa-nyc', nyc: 'usa-nyc', toronto: 'canada', vancouver: 'canada', london: 'uk-london',
    cotswolds: 'uk-cotswolds', cornwall: 'uk', devon: 'uk', edinburgh: 'uk', scotland: 'uk', wales: 'uk',
    dublin: 'ireland', 'buenos aires': 'argentina', 'rio': 'brazil', cancun: 'mexico',
  }
  for (const [k, v] of Object.entries(aliases)) if (t.includes(k)) return v
  for (const p of REFERENCE_PRICES) if (t.includes(p.label.toLowerCase()) || t.includes(p.key.replace('-', ' '))) return p.key
  return null
}

export const STYLE_MULT = [0.7, 1, 1.6]
export const STYLE_LABELS = ['Casual', 'Mid-range', 'Special']

export interface Habits {
  people: number
  dinners: number
  lunches: number
  coffees: number
  drinks: number
  style: number
  driving: boolean
  rentalCar: boolean
  kmPerDay: number
}

export function habitsFrom(s: Settings, people = 2): Habits {
  return {
    people,
    dinners: s.dinners_per_week,
    lunches: s.lunches_per_week,
    coffees: Number(s.coffees_per_day),
    drinks: s.drinks_per_week,
    style: s.dining_style,
    driving: false,
    rentalCar: false,
    kmPerDay: s.km_per_day,
  }
}

export interface BudgetLine { category: string; amount: number; how: string }

/** Budget for `days` days in a place, from habits × local prices. */
export function computeBudget(p: PriceSet, h: Habits, days: number): BudgetLine[] {
  const m = STYLE_MULT[h.style] ?? 1
  const wk = days / 7
  const dinner = h.dinners * wk * p.dinner * m * h.people
  const lunch = h.lunches * wk * p.lunch * m * h.people
  const coffee = h.coffees * days * p.coffee * h.people
  const drink = h.drinks * wk * p.drink * h.people
  const outShare = Math.min(0.7, (h.dinners + h.lunches) / 14)
  const groc = p.groceries_week * h.people * wk * (1 - outShare)
  const car = h.driving && h.rentalCar ? p.car_day * days : 0
  const km = h.driving ? h.kmPerDay * days : 0
  const fuel = (km * 6.5) / 100 * p.fuel_litre
  const f = (n: number) => '£' + n.toFixed(2)
  return [
    { category: 'Eating out', amount: dinner + lunch, how: `${h.dinners} dinners and ${h.lunches} lunches a week · about £${Math.round(p.dinner * m)} a dinner each` },
    { category: 'Coffee & drinks', amount: coffee + drink, how: `${h.coffees} coffee${h.coffees === 1 ? '' : 's'} a day at ${f(p.coffee)}, ${h.drinks} drink${h.drinks === 1 ? '' : 's'} a week each at ${f(p.drink)}` },
    { category: 'Groceries', amount: groc, how: `£${Math.round(p.groceries_week)} a person a week, less meals out` },
    { category: 'Car & petrol', amount: car + fuel, how: h.driving ? `${h.rentalCar ? `Rental about £${Math.round(p.car_day)} a day · ` : ''}about ${km} km at ${f(p.fuel_litre)} a litre` : 'Not driving' },
  ]
}

export function tripDays(t: Trip) {
  const ms = new Date(t.end_date).getTime() - new Date(t.start_date).getTime()
  return Math.max(1, Math.round(ms / 86400000))
}
