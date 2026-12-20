import { useState } from 'react'
import { useData } from '../../lib/data'
import type { Trip } from '../../lib/types'
import { guessPriceKey } from '../../lib/prices'
import { ZONE_LABEL, ZONE_OPTIONS, autoZone, isZone } from '../../lib/residency'
import { ErrorText, Field, Modal } from '../ui'

export function TripForm({ onClose, existing, onSaved }: { onClose: () => void; existing?: Trip; onSaved?: () => void }) {
  const { save, remove, prices } = useData()
  const [name, setName] = useState(existing?.name ?? '')
  const [place, setPlace] = useState(existing?.place ?? '')
  const [start, setStart] = useState(existing?.start_date ?? '')
  const [end, setEnd] = useState(existing?.end_date ?? '')
  const [people, setPeople] = useState(existing?.people ?? 2)
  const [priceKey, setPriceKey] = useState(existing?.price_key ?? '')
  const [zone, setZone] = useState(isZone(existing?.country) ? existing!.country! : '')
  const [notes, setNotes] = useState(existing?.notes ?? '')
  const [cover, setCover] = useState(existing?.cover_image ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const guessed = guessPriceKey(`${place} ${name}`)
  const effectiveKey = priceKey || guessed || ''

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!place.trim() || !start || !end) return setError('Add a place and both dates.')
    if (end < start) return setError('The end date is before the start date.')
    setBusy(true); setError(null)
    try {
      await save('trips', {
        id: existing?.id, name: name.trim() || place.trim(), place: place.trim(), start_date: start, end_date: end,
        people, price_key: effectiveKey || null, country: zone || null, notes: notes.trim() || null, cover_image: cover.trim() || null,
      })
      onSaved?.()
      onClose()
    } catch (err) { setError((err as Error).message); setBusy(false) }
  }

  return (
    <Modal title={existing ? 'Edit trip' : 'Plan a new trip'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Where are you going?">
          <input className="input" value={place} onChange={(e) => setPlace(e.target.value)} placeholder="e.g. Lisbon and Porto" autoFocus />
        </Field>
        <Field label="Trip name (optional)">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={place || 'Spring in Portugal'} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="From"><input type="date" className="input" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
          <Field label="To"><input type="date" className="input" value={end} min={start} onChange={(e) => setEnd(e.target.value)} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="How many people?">
            <input type="number" min={1} max={12} className="input" value={people} onChange={(e) => setPeople(Number(e.target.value) || 1)} />
          </Field>
          <Field label="Price local costs like">
            <select className="input" value={effectiveKey} onChange={(e) => setPriceKey(e.target.value)}>
              <option value="">Choose a place</option>
              {prices.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Counts toward days in">
          <select className="input" value={zone} onChange={(e) => setZone(e.target.value)}>
            <option value="">Work it out ({ZONE_LABEL[autoZone({ place, name, price_key: effectiveKey || null })]})</option>
            {ZONE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </Field>
        <Field label="Cover photo link (optional, otherwise we find photos of the place)">
          <input className="input" type="url" value={cover} onChange={(e) => setCover(e.target.value)} />
        </Field>
        <Field label="Notes">
          <textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <ErrorText error={error} />
        <div className="flex gap-2 pt-2">
          {existing && (
            <button type="button" className="btn-ghost text-rose-dark" disabled={busy}
              onClick={async () => { if (confirm('Delete this trip and its bookings?')) { await remove('trips', existing.id); onClose() } }}>
              Delete
            </button>
          )}
          <button className="btn-primary flex-1" disabled={busy}>{busy ? 'Saving…' : 'Save trip'}</button>
        </div>
      </form>
    </Modal>
  )
}
