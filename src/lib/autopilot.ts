import { differenceInCalendarDays, parseISO } from 'date-fns'
import type { Expense, PriceSet, Settings, Trip, TripBudget } from './types'
import { computeBudget, habitsFrom, tripDays } from './prices'
import { todayISO } from './format'

export const DAY_CATEGORIES = ['Eating out', 'Coffee & drinks', 'Groceries', 'Car & petrol', 'Transport', 'Activities', 'Shopping', 'Other']

/** Day-to-day budget for a trip: saved budget lines if any, otherwise worked out from habits × local prices. */
export function tripDayBudget(trip: Trip, budgets: TripBudget[], settings: Settings, price: PriceSet) {
  const saved = budgets.filter((b) => b.trip_id === trip.id)
  if (saved.length) return { lines: saved.map((b) => ({ category: b.category, amount: b.amount })), source: 'saved' as const }
  const lines = computeBudget(price, habitsFrom(settings, trip.people), tripDays(trip))
  return { lines: lines.filter((l) => l.amount > 0).map(({ category, amount }) => ({ category, amount })), source: 'worked out' as const }
}

export function todayOnTrip(trip: Trip, budgets: TripBudget[], settings: Settings, price: PriceSet, expenses: Expense[]) {
  const today = todayISO()
  const { lines } = tripDayBudget(trip, budgets, settings, price)
  const total = lines.reduce((s, l) => s + l.amount, 0)
  const tripSpend = expenses.filter((e) => e.trip_id === trip.id)
  const spentBefore = tripSpend.filter((e) => e.spent_on < today).reduce((s, e) => s + e.amount, 0)
  const spentToday = tripSpend.filter((e) => e.spent_on === today).reduce((s, e) => s + e.amount, 0)
  const daysLeft = Math.max(1, differenceInCalendarDays(parseISO(trip.end_date), parseISO(today)) + 1)
  const dayNo = differenceInCalendarDays(parseISO(today), parseISO(trip.start_date)) + 1
  const allowance = Math.max(0, (total - spentBefore) / daysLeft)
  const spent = spentBefore + spentToday
  const nudges: string[] = []
  const evenPace = total * (dayNo / (tripDays(trip) + 1))
  if (spent > evenPace * 1.15) nudges.push(`You're ${'£' + Math.round(spent - evenPace)} ahead of an even pace. Today's allowance has been trimmed to make up for it.`)
  else if (spent < evenPace * 0.85 && dayNo > 1) nudges.push(`You're ${'£' + Math.round(evenPace - spent)} under pace, so there's room for a nicer dinner.`)
  const eatOut = lines.find((l) => l.category === 'Eating out')
  if (eatOut) {
    const eatSpent = tripSpend.filter((e) => e.category === 'Eating out').reduce((s, e) => s + e.amount, 0)
    if (eatSpent > eatOut.amount) nudges.push('Eating out is over its budget for this trip.')
  }
  return { total, spent, spentToday, allowance, left: Math.max(0, allowance - spentToday), daysLeft, dayNo, nudges }
}
