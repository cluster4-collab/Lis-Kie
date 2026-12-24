export type BookingKind = 'flight' | 'airbnb' | 'booking' | 'swap' | 'train' | 'car' | 'other'
export type BookingStatus = 'estimate' | 'booked' | 'paid' | 'swap'

export interface Member { email: string; display_name: string }

export interface Trip {
  id: string
  name: string
  place: string
  country: string | null
  price_key: string | null
  start_date: string
  end_date: string
  people: number
  notes: string | null
  cover_image: string | null
}

export interface Booking {
  id: string
  trip_id: string | null
  kind: BookingKind
  title: string
  details: string | null
  reference: string | null
  start_date: string
  start_time: string | null
  end_date: string | null
  end_time: string | null
  cost: number
  status: BookingStatus
  due_date: string | null
  due_amount: number | null
  link: string | null
  directions: string | null
  access_info: string | null
  notes: string | null
  images: string[]
  /** The planned flight picked from the suggestions. Choosing another one swaps it. */
  suggested?: boolean
  listing?: Listing | null
}

/** A hotel's public details, from Google Hotels. */
export interface Hotel {
  token: string
  name: string
  address: string | null
  phone: string | null
  lat: number | null
  lng: number | null
  /** Metres from the coordinates on the confirmation, when it had them. */
  away: number | null
  website: string | null
  description: string | null
  stars: number | null
  rating: number | null
  reviews: number | null
  amenities: string[]
  check_in: string | null
  check_out: string | null
  images: string[]
}

/** What the hotel-details function found for a booking. "pending" means it hasn't looked yet. */
export interface Listing {
  status: 'pending' | 'matched' | 'choose' | 'none'
  hotel?: Hotel | null
  options?: Hotel[]
  lat?: number | null
  lng?: number | null
  at?: string
}

export type Split = 'even' | 'payer_only' | 'other_only'

export interface Expense {
  id: string
  spent_on: string
  description: string
  category: string
  trip_id: string | null
  paid_by: string
  split: Split
  amount: number
  original_amount: number | null
  original_currency: string | null
}

export interface CalEvent {
  id: string
  trip_id: string | null
  title: string
  event_date: string
  event_time: string | null
  kind: 'payment' | 'bill' | 'other'
  amount: number | null
}

export interface TripBudget { trip_id: string; category: string; amount: number; source: string }

export interface Settings {
  id: 1
  home_place: string
  home_price_key: string | null
  everyday_budget: number | null
  annual_travel_budget: number | null
  dinners_per_week: number
  lunches_per_week: number
  coffees_per_day: number
  drinks_per_week: number
  dining_style: number
  km_per_day: number
  autopilot: boolean
  annual_stay_budget: number | null
  annual_flight_budget: number | null
  annual_meals_budget: number | null
  annual_misc_budget: number | null
  residency: Residency
  flight_prefs?: FlightPrefs
}

/** How flight suggestions are chosen. Missing answers use the defaults in lib/flights. */
export interface FlightPrefs {
  /** Flights at least this many hours long also show premium economy. */
  long_hours?: number
  /** Connections shorter than this many minutes count as too tight. */
  min_layover?: number
  /** Refresh suggestions once a week. */
  weekly?: boolean
}

/** Shared answers for the tax residency guides on the Days tab. */
export interface Residency {
  /** South Africa days entered by hand, keyed by the year a SA tax year ends in (Mar to Feb). */
  za_years?: Record<string, number>
  uk_prior_resident?: boolean
  uk_ties?: { family?: boolean; accommodation?: boolean; work?: boolean }
  cy_ties?: { work?: boolean; home?: boolean }
  /** They hold Cyprus residency, so the Cyprus 90-in-180 visitor limit doesn't apply. */
  cy_resident?: boolean
  /** UK days entered by hand, keyed by the year a UK tax year starts in. */
  uk_years?: Record<string, number>
  /** US days entered by hand, keyed by calendar year, for the substantial presence test. */
  us_years?: Record<string, number>
  /** ESTA expiry date for each traveller, keyed by display name. */
  esta?: Record<string, string>
}

export interface PriceSet {
  key: string
  label: string
  dinner: number
  lunch: number
  coffee: number
  drink: number
  groceries_week: number
  fuel_litre: number
  car_day: number
  source?: string
  updated_at?: string
}

export const HOME_CATEGORIES = ['Groceries', 'Eating out', 'Coffee & drinks', 'Bills & subscriptions', 'Transport', 'Petrol', 'Gifts', 'Health', 'Other']
export const TRIP_CATEGORIES = ['Eating out', 'Coffee & drinks', 'Groceries', 'Transport', 'Car & petrol', 'Activities', 'Shopping', 'Other']
export const ALL_CATEGORIES = Array.from(new Set([...HOME_CATEGORIES, ...TRIP_CATEGORIES]))

export const KIND_META: Record<BookingKind, { label: string; short: string; tint: string; ink: string; bar: string }> = {
  flight: { label: 'Flight', short: 'FLY', tint: 'bg-blue-tint', ink: 'text-blue', bar: '#2D5DA8' },
  airbnb: { label: 'Airbnb', short: 'BnB', tint: 'bg-rose-tint', ink: 'text-rose-dark', bar: '#E58A96' },
  booking: { label: 'Booking.com', short: 'BKG', tint: 'bg-[#eef3fb]', ink: 'text-[#1c3a66]', bar: '#7FA3DA' },
  swap: { label: 'House swap', short: 'SWP', tint: 'bg-teal-tint', ink: 'text-teal', bar: '#5FB3A5' },
  train: { label: 'Train', short: 'TRN', tint: 'bg-grey-tint', ink: 'text-[#4a4a4a]', bar: '#9A9A9A' },
  car: { label: 'Car hire', short: 'CAR', tint: 'bg-grey-tint', ink: 'text-[#4a4a4a]', bar: '#9A9A9A' },
  other: { label: 'Other', short: 'OTH', tint: 'bg-grey-tint', ink: 'text-[#4a4a4a]', bar: '#9A9A9A' },
}

export const STAY_KINDS: BookingKind[] = ['airbnb', 'booking', 'swap']
