import { useEffect, useState } from 'react'
import { useData, usePeople } from '../../lib/data'
import { HOME_CATEGORIES, TRIP_CATEGORIES, type Expense, type Split } from '../../lib/types'
import { todayISO } from '../../lib/format'
import { ErrorText, Field, Modal, Seg } from '../ui'

const CURRENCIES = ['GBP', 'EUR', 'USD', 'ZAR', 'JPY', 'CHF', 'AUD', 'CAD', 'NZD', 'SEK', 'NOK', 'DKK', 'CZK', 'PLN', 'HUF', 'TRY', 'MAD', 'AED', 'THB', 'INR', 'MXN', 'SGD']

async function toGBP(amount: number, currency: string) {
  if (currency === 'GBP') return amount
  const r = await fetch(`https://api.frankfurter.dev/v1/latest?base=${currency}&symbols=GBP`)
  if (!r.ok) throw new Error('Could not fetch the exchange rate. Enter the amount in £ instead.')
  const j = await r.json()
  return Math.round(amount * j.rates.GBP * 100) / 100
}

export function ExpenseForm({ onClose, existing }: { onClose: () => void; existing?: Expense }) {
  const { trips, currentTrip, save, remove, me } = useData()
  const people = usePeople()
  const [date, setDate] = useState(existing?.spent_on ?? todayISO())
  const autoTrip = trips.find((t) => t.start_date <= date && t.end_date >= date) ?? null
  const [tripId, setTripId] = useState<string>(existing ? existing.trip_id ?? '' : currentTrip?.id ?? '')
  const [amount, setAmount] = useState(existing ? String(existing.original_amount ?? existing.amount) : '')
  const [currency, setCurrency] = useState(existing?.original_currency ?? 'GBP')
  const [category, setCategory] = useState(existing?.category ?? (currentTrip ? 'Eating out' : 'Groceries'))
  const [description, setDescription] = useState(existing?.description ?? '')
  const [paidBy, setPaidBy] = useState(existing?.paid_by ?? me?.display_name ?? people[0]!)
  const [split, setSplit] = useState<Split>(existing?.split ?? 'even')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!existing) setTripId(autoTrip?.id ?? '')
  }, [autoTrip?.id, existing])

  const cats = tripId ? TRIP_CATEGORIES : HOME_CATEGORIES
  const bump = (n: number) => setAmount(String((Number(amount) || 0) + n))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const a = Number(amount)
    if (!a || a < 0) return setError('Enter an amount.')
    setBusy(true); setError(null)
    try {
      const gbpAmount = await toGBP(a, currency)
      await save('expenses', {
        id: existing?.id,
        spent_on: date,
        description: description.trim() || category,
        category,
        trip_id: tripId || null,
        paid_by: paidBy,
        split,
        amount: gbpAmount,
        original_amount: currency === 'GBP' ? null : a,
        original_currency: currency === 'GBP' ? null : currency,
      })
      onClose()
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  const other = people.find((p) => p !== paidBy) ?? 'the other'
  return (
    <Modal title={existing ? 'Edit spend' : 'Add a spend'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div className="flex items-stretch gap-2">
          <select className="input w-24" value={currency} onChange={(e) => setCurrency(e.target.value)} aria-label="Currency">
            {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
          </select>
          <input className="input text-2xl font-bold" inputMode="decimal" placeholder="0.00" autoFocus value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} aria-label="Amount" />
        </div>
        <div className="flex gap-2">
          {[5, 10, 20].map((n) => <button type="button" key={n} className="btn-ghost flex-1" onClick={() => bump(n)}>+{n}</button>)}
          <button type="button" className="btn-ghost flex-1" onClick={() => setAmount('')}>Clear</button>
        </div>
        {currency !== 'GBP' && <p className="text-xs text-muted">We convert to £ at today's rate when you save.</p>}
        <div className="flex flex-wrap gap-2">
          {cats.map((c) => <button type="button" key={c} className="pill" aria-pressed={c === category} onClick={() => setCategory(c)}>{c}</button>)}
        </div>
        <Field label="What was it? (optional)">
          <input className="input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder={category} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date"><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Where">
            <select className="input" value={tripId} onChange={(e) => setTripId(e.target.value)}>
              <option value="">Not on a trip</option>
              {trips.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </Field>
        </div>
        <div>
          <span className="label">Who paid</span>
          <Seg value={paidBy} onChange={setPaidBy} options={[...people.map((p) => ({ value: p, label: p })), { value: 'Joint', label: 'Joint account' }]} />
        </div>
        {paidBy !== 'Joint' && (
          <div>
            <span className="label">Split</span>
            <Seg value={split} onChange={setSplit} options={[
              { value: 'even', label: '50/50' },
              { value: 'payer_only', label: `Just ${paidBy}` },
              { value: 'other_only', label: `All ${other}'s` },
            ]} />
          </div>
        )}
        <ErrorText error={error} />
        <div className="flex gap-2 pt-2">
          {existing && (
            <button type="button" className="btn-ghost text-rose-dark" disabled={busy}
              onClick={async () => { if (confirm('Delete this spend?')) { await remove('expenses', existing.id); onClose() } }}>
              Delete
            </button>
          )}
          <button className="btn-primary flex-1" disabled={busy}>{busy ? 'Saving…' : 'Save spend'}</button>
        </div>
      </form>
    </Modal>
  )
}
