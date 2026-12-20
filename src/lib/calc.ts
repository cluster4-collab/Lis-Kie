import type { Booking, Expense, Trip, TripBudget } from './types'

/** Positive result: people[1] owes people[0]. Negative: people[0] owes people[1]. */
export function settleUp(expenses: Expense[], people: string[]) {
  const [a, b] = people
  let bOwesA = 0
  for (const e of expenses) {
    const payerIsA = e.paid_by === a
    const payerIsB = e.paid_by === b
    if (!payerIsA && !payerIsB) continue
    const share = e.split === 'even' ? e.amount / 2 : e.split === 'other_only' ? e.amount : 0
    bOwesA += payerIsA ? share : -share
  }
  return bOwesA
}

export function settleText(expenses: Expense[], people: string[]) {
  const v = settleUp(expenses, people)
  if (Math.abs(v) < 0.5) return { text: 'All square', amount: 0 }
  return v > 0
    ? { text: `${people[1]} owes ${people[0]}`, amount: v }
    : { text: `${people[0]} owes ${people[1]}`, amount: -v }
}

export function tripTotals(trip: Trip, bookings: Booking[], budgets: TripBudget[], expenses: Expense[]) {
  const bs = bookings.filter((b) => b.trip_id === trip.id)
  const booked = bs.filter((b) => b.status === 'booked' || b.status === 'paid').reduce((s, b) => s + b.cost, 0)
  const due = bs.filter((b) => b.status === 'booked').reduce((s, b) => s + (b.due_amount ?? b.cost), 0)
  const estBookings = bs.filter((b) => b.status === 'estimate').reduce((s, b) => s + b.cost, 0)
  const dayBudget = budgets.filter((x) => x.trip_id === trip.id).reduce((s, x) => s + x.amount, 0)
  const spent = expenses.filter((e) => e.trip_id === trip.id).reduce((s, e) => s + e.amount, 0)
  return { booked, due, estimate: estBookings + dayBudget, dayBudget, spent, total: booked + estBookings + dayBudget }
}

/** A stay's cost as a percentage of the yearly stay budget (null if no budget set). */
export function stayShare(b: Booking, annual: number | null | undefined) {
  if (!annual || annual <= 0) return null
  return (b.cost / annual) * 100
}
