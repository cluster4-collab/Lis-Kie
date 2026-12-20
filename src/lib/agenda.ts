import type { Booking, CalEvent, Trip } from './types'
import { KIND_META, STAY_KINDS } from './types'

export interface AgendaItem {
  date: string
  time: string | null
  title: string
  sub: string
  badge: string
  tint: string
  ink: string
  bar: string
  booking?: Booking
  event?: CalEvent
}

const gbp = (n: number) => '£' + Math.round(n).toLocaleString('en-GB')

export function agendaItems(bookings: Booking[], events: CalEvent[], trips: Trip[]): AgendaItem[] {
  const tripName = (id: string | null) => trips.find((t) => t.id === id)?.name ?? ''
  const out: AgendaItem[] = []
  for (const b of bookings) {
    const m = KIND_META[b.kind]
    const stay = STAY_KINDS.includes(b.kind)
    out.push({
      date: b.start_date, time: b.start_time, booking: b, badge: m.label, tint: m.tint, ink: m.ink, bar: m.bar,
      title: stay ? `Check in · ${b.title}` : b.kind === 'car' ? `Pick up car · ${b.title}` : b.title,
      sub: [tripName(b.trip_id), b.details].filter(Boolean).join(' · '),
    })
    if (b.end_date && (stay || b.kind === 'car') && b.end_date !== b.start_date) {
      out.push({
        date: b.end_date, time: b.end_time, booking: b, badge: m.label, tint: m.tint, ink: m.ink, bar: m.bar,
        title: stay ? `Check out · ${b.title}` : `Return car · ${b.title}`, sub: tripName(b.trip_id),
      })
    }
    if (b.status === 'booked' && b.due_date) {
      out.push({
        date: b.due_date, time: null, booking: b, badge: 'Due', tint: 'bg-amber-tint', ink: 'text-amber', bar: '#E0A030',
        title: `Pay ${m.label} · ${b.title}`, sub: `${tripName(b.trip_id)} · ${gbp(b.due_amount ?? b.cost)} due`,
      })
    }
  }
  for (const e of events) {
    const pay = e.kind !== 'other'
    out.push({
      date: e.event_date, time: e.event_time, event: e, badge: e.kind === 'payment' ? 'Due' : e.kind === 'bill' ? 'Bill' : 'Plan',
      tint: pay ? 'bg-amber-tint' : 'bg-grey-tint', ink: pay ? 'text-amber' : 'text-[#4a4a4a]', bar: pay ? '#E0A030' : '#9A9A9A',
      title: e.title, sub: [tripName(e.trip_id), e.amount != null ? gbp(e.amount) : ''].filter(Boolean).join(' · '),
    })
  }
  return out.sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')))
}

/** The stay (if any) covering the night of `date`. */
export function stayOn(bookings: Booking[], date: string) {
  return bookings.find((b) => STAY_KINDS.includes(b.kind) && b.start_date <= date && (b.end_date ?? b.start_date) > date)
}
