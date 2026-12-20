import { useState } from 'react'
import { useData } from '../../lib/data'
import { KIND_META, STAY_KINDS, type Booking, type BookingKind, type BookingStatus } from '../../lib/types'
import { ErrorText, Field, Modal, Seg } from '../ui'

const KINDS: BookingKind[] = ['flight', 'airbnb', 'booking', 'swap', 'train', 'car', 'other']

export function BookingForm({ onClose, existing, tripId, kind: initialKind }: { onClose: () => void; existing?: Booking; tripId?: string | null; kind?: BookingKind }) {
  const { save, remove, trips } = useData()
  const trip = trips.find((t) => t.id === (existing?.trip_id ?? tripId))
  const [kind, setKind] = useState<BookingKind>(existing?.kind ?? initialKind ?? 'flight')
  const [trip_id, setTripId] = useState(existing?.trip_id ?? tripId ?? '')
  const [title, setTitle] = useState(existing?.title ?? '')
  const [details, setDetails] = useState(existing?.details ?? '')
  const [reference, setReference] = useState(existing?.reference ?? '')
  const [start, setStart] = useState(existing?.start_date ?? trip?.start_date ?? '')
  const [startTime, setStartTime] = useState(existing?.start_time ?? '')
  const [end, setEnd] = useState(existing?.end_date ?? '')
  const [endTime, setEndTime] = useState(existing?.end_time ?? '')
  const [cost, setCost] = useState(existing ? String(existing.cost) : '')
  const [status, setStatus] = useState<BookingStatus>(existing?.status ?? 'paid')
  const [dueDate, setDueDate] = useState(existing?.due_date ?? '')
  const [dueAmount, setDueAmount] = useState(existing?.due_amount != null ? String(existing.due_amount) : '')
  const [link, setLink] = useState(existing?.link ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const isStay = STAY_KINDS.includes(kind)
  const isSwap = kind === 'swap'

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim() || !start) return setError('Add a title and a date.')
    setBusy(true); setError(null)
    try {
      await save('bookings', {
        id: existing?.id, kind, trip_id: trip_id || null, title: title.trim(), details: details.trim() || null,
        reference: reference.trim() || null, start_date: start, start_time: startTime || null, end_date: end || null,
        end_time: endTime || null, cost: Number(cost) || 0, status: isSwap && !Number(cost) ? 'swap' : status,
        due_date: status === 'booked' ? dueDate || null : null,
        due_amount: status === 'booked' && dueAmount ? Number(dueAmount) : null, link: link.trim() || null,
      })
      onClose()
    } catch (err) { setError((err as Error).message); setBusy(false) }
  }

  return (
    <Modal title={existing ? 'Edit booking' : 'Add a booking'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {KINDS.map((k) => <button type="button" key={k} className="pill" aria-pressed={k === kind} onClick={() => setKind(k)}>{KIND_META[k].label}</button>)}
        </div>
        <Field label="Trip">
          <select className="input" value={trip_id} onChange={(e) => setTripId(e.target.value)}>
            <option value="">Not part of a trip</option>
            {trips.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </Field>
        <Field label={kind === 'flight' ? 'From and to' : isSwap ? 'Who you swap with' : isStay ? 'Place name' : 'What'}>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)}
            placeholder={kind === 'flight' ? 'London Heathrow to Lisbon' : isSwap ? 'Swap with the … family' : isStay ? 'Alfama loft' : ''} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={isStay ? 'Check in' : kind === 'car' ? 'Pick up' : 'Date'}><input type="date" className="input" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
          <Field label="Time"><input type="time" className="input" value={startTime} onChange={(e) => setStartTime(e.target.value)} /></Field>
          {(isStay || kind === 'car' || kind === 'flight') && <>
            <Field label={isStay ? 'Check out' : kind === 'car' ? 'Drop off' : 'Arrives (if a different day)'}><input type="date" className="input" value={end} min={start} onChange={(e) => setEnd(e.target.value)} /></Field>
            <Field label="Time"><input type="time" className="input" value={endTime} onChange={(e) => setEndTime(e.target.value)} /></Field>
          </>}
        </div>
        <Field label={isSwap ? 'Keys, house rules, their dates at yours' : 'Details (seats, bags, check-in notes)'}>
          <textarea className="input" rows={2} value={details} onChange={(e) => setDetails(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Booking reference"><input className="input" value={reference} onChange={(e) => setReference(e.target.value)} /></Field>
          <Field label={isSwap ? 'Cost or deposit (£)' : 'Total cost (£)'}><input className="input" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value.replace(/[^0-9.]/g, ''))} /></Field>
        </div>
        {!(isSwap && !Number(cost)) && (
          <div>
            <span className="label">Status</span>
            <Seg value={status} onChange={setStatus} options={[
              { value: 'estimate', label: 'Not booked yet' },
              { value: 'booked', label: 'Booked, money due' },
              { value: 'paid', label: 'Paid' },
            ]} />
          </div>
        )}
        {status === 'booked' && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Payment due on"><input type="date" className="input" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
            <Field label="Amount due (£)"><input className="input" inputMode="decimal" value={dueAmount} onChange={(e) => setDueAmount(e.target.value.replace(/[^0-9.]/g, ''))} placeholder={cost} /></Field>
          </div>
        )}
        <Field label="Link (listing or booking page)"><input className="input" type="url" value={link} onChange={(e) => setLink(e.target.value)} /></Field>
        <ErrorText error={error} />
        <div className="flex gap-2 pt-2">
          {existing && (
            <button type="button" className="btn-ghost text-rose-dark" disabled={busy}
              onClick={async () => { if (confirm('Delete this booking?')) { await remove('bookings', existing.id); onClose() } }}>
              Delete
            </button>
          )}
          <button className="btn-primary flex-1" disabled={busy}>{busy ? 'Saving…' : 'Save booking'}</button>
        </div>
      </form>
    </Modal>
  )
}
