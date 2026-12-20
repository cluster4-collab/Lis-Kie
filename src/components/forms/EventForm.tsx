import { useState } from 'react'
import { useData } from '../../lib/data'
import type { CalEvent } from '../../lib/types'
import { ErrorText, Field, Modal, Seg } from '../ui'

export function EventForm({ onClose, existing, date }: { onClose: () => void; existing?: CalEvent; date?: string }) {
  const { save, remove, trips } = useData()
  const [title, setTitle] = useState(existing?.title ?? '')
  const [eventDate, setEventDate] = useState(existing?.event_date ?? date ?? '')
  const [time, setTime] = useState(existing?.event_time ?? '')
  const [kind, setKind] = useState<CalEvent['kind']>(existing?.kind ?? 'other')
  const [amount, setAmount] = useState(existing?.amount != null ? String(existing.amount) : '')
  const [tripId, setTripId] = useState(existing?.trip_id ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim() || !eventDate) return setError('Add a title and a date.')
    setBusy(true)
    try {
      await save('events', { id: existing?.id, title: title.trim(), event_date: eventDate, event_time: time || null, kind, amount: amount ? Number(amount) : null, trip_id: tripId || null })
      onClose()
    } catch (err) { setError((err as Error).message); setBusy(false) }
  }

  return (
    <Modal title={existing ? 'Edit calendar item' : 'Add to calendar'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Seg value={kind} onChange={setKind} options={[{ value: 'other', label: 'Plan' }, { value: 'payment', label: 'Payment due' }, { value: 'bill', label: 'Home bill' }]} />
        <Field label="What"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date"><input type="date" className="input" value={eventDate} onChange={(e) => setEventDate(e.target.value)} /></Field>
          <Field label="Time"><input type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount (£, optional)"><input className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} /></Field>
          <Field label="Trip">
            <select className="input" value={tripId} onChange={(e) => setTripId(e.target.value)}>
              <option value="">None</option>
              {trips.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </Field>
        </div>
        <ErrorText error={error} />
        <div className="flex gap-2 pt-2">
          {existing && <button type="button" className="btn-ghost text-rose-dark" onClick={async () => { if (confirm('Delete this item?')) { await remove('events', existing.id); onClose() } }}>Delete</button>}
          <button className="btn-primary flex-1" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  )
}
