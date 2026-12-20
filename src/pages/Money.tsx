import { useState } from 'react'
import { addMonths, format, parseISO } from 'date-fns'
import { useData, usePeople } from '../lib/data'
import { settleText, settleUp } from '../lib/calc'
import { tripDayBudget } from '../lib/autopilot'
import { fmt, gbp, gbp2, todayISO } from '../lib/format'
import type { Expense } from '../lib/types'
import { ExpenseForm } from '../components/forms/ExpenseForm'
import { Bar, Empty, Seg } from '../components/ui'

export const SETTLE = 'Settle up'

export function Money() {
  const { expenses, trips, budgets, settings, priceFor, save } = useData()
  const people = usePeople()
  const [month, setMonth] = useState(() => todayISO().slice(0, 7))
  const [scope, setScope] = useState<'all' | 'home' | 'trips'>('all')
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<Expense | null>(null)

  const inMonth = expenses.filter((e) => e.spent_on.startsWith(month))
  const shown = inMonth.filter((e) => scope === 'all' || (scope === 'home' ? !e.trip_id : !!e.trip_id))
  const spendOnly = (xs: Expense[]) => xs.filter((e) => e.category !== SETTLE)
  const home = spendOnly(inMonth.filter((e) => !e.trip_id)).reduce((s, e) => s + e.amount, 0)
  const settle = settleText(expenses, people)
  const tripName = (id: string | null) => trips.find((t) => t.id === id)?.name
  const activeTrips = trips.filter((t) => expenses.some((e) => e.trip_id === t.id) || (t.start_date.slice(0, 7) <= month && t.end_date.slice(0, 7) >= month))

  async function markSettled() {
    const v = settleUp(expenses, people)
    if (Math.abs(v) < 0.5) return
    const debtor = v > 0 ? people[1]! : people[0]!
    if (!confirm(`Record that ${debtor} paid ${gbp2(Math.abs(v))} to settle up?`)) return
    await save('expenses', { spent_on: todayISO(), description: `${debtor} settled up`, category: SETTLE, trip_id: null, paid_by: debtor, split: 'other_only', amount: Math.round(Math.abs(v) * 100) / 100 })
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="display text-3xl font-semibold md:text-4xl">Day to day money</h1>
        <button className="btn-primary ml-auto" onClick={() => setAdding(true)}>+ Add spend</button>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="card">
          <p className="text-sm font-semibold text-muted">Everyday · {format(parseISO(month + '-01'), 'MMMM')}</p>
          <p className="mt-1 text-2xl font-extrabold">{gbp(home)}{settings.everyday_budget ? <span className="text-sm font-semibold text-muted"> of {gbp(settings.everyday_budget)}</span> : null}</p>
          {settings.everyday_budget ? <div className="mt-2"><Bar value={home} max={settings.everyday_budget} /></div> : null}
        </div>
        {activeTrips.slice(0, 1).map((t) => {
          const plan = tripDayBudget(t, budgets, settings, priceFor(t.price_key))
          const b = plan.lines.reduce((s, l) => s + l.amount, 0)
          const spent = spendOnly(expenses.filter((e) => e.trip_id === t.id)).reduce((s, e) => s + e.amount, 0)
          return (
            <div key={t.id} className="card">
              <p className="text-sm font-semibold text-muted">{t.name} · of {gbp(b)} {plan.source === 'saved' ? 'budget' : 'est.'}</p>
              <p className="mt-1 text-2xl font-extrabold">{gbp(spent)}</p>
              <div className="mt-2"><Bar value={spent} max={b} color="bg-teal" /></div>
            </div>
          )
        })}
        <div className="card">
          <p className="text-sm font-semibold text-muted">Settle up</p>
          <p className="mt-1 text-2xl font-extrabold">{settle.amount ? `${settle.text} ${gbp2(settle.amount)}` : 'All square'}</p>
          <p className="text-xs text-muted">Split 50/50 unless marked otherwise</p>
          {settle.amount > 0 && <button className="btn-ghost mt-2" onClick={markSettled}>Mark as settled</button>}
        </div>
      </div>

      <div className="card">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1">
            <button className="btn-ghost px-3" onClick={() => setMonth(format(addMonths(parseISO(month + '-01'), -1), 'yyyy-MM'))} aria-label="Previous month">‹</button>
            <span className="w-32 text-center font-bold">{format(parseISO(month + '-01'), 'MMMM yyyy')}</span>
            <button className="btn-ghost px-3" onClick={() => setMonth(format(addMonths(parseISO(month + '-01'), 1), 'yyyy-MM'))} aria-label="Next month">›</button>
          </div>
          <div className="ml-auto"><Seg value={scope} onChange={setScope} options={[{ value: 'all', label: 'Everything' }, { value: 'home', label: 'At home' }, { value: 'trips', label: 'On trips' }]} /></div>
        </div>
        {shown.length === 0 ? <div className="mt-4"><Empty title="No spending logged this month">Tap “+ Spend” whenever you pay for something. It takes three taps on your phone.</Empty></div> : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-line text-left text-xs text-muted"><th className="py-2">Date</th><th>What</th><th>Category</th><th>Paid by</th><th className="text-right">Amount</th></tr></thead>
              <tbody>
                {shown.map((e) => (
                  <tr key={e.id} className="cursor-pointer border-b border-line last:border-0 hover:bg-grey-tint" onClick={() => setEditing(e)}>
                    <td className="whitespace-nowrap py-2.5 pr-3">{fmt(e.spent_on, 'EEE d MMM')}</td>
                    <td className="pr-3 font-semibold">{e.description}</td>
                    <td className="pr-3 text-muted">{tripName(e.trip_id) ?? 'Home'} · {e.category}</td>
                    <td className="pr-3">{e.paid_by}{e.split !== 'even' && e.paid_by !== 'Joint' ? <span className="text-xs text-muted"> · {e.split === 'payer_only' ? 'own' : 'for other'}</span> : null}</td>
                    <td className="whitespace-nowrap text-right font-semibold">{gbp2(e.amount)}{e.original_currency && <span className="block text-xs font-normal text-muted">{e.original_amount} {e.original_currency}</span>}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td colSpan={4} className="pt-3 font-semibold">This view</td><td className="pt-3 text-right font-extrabold">{gbp2(spendOnly(shown).reduce((s, e) => s + e.amount, 0))}</td></tr></tfoot>
            </table>
          </div>
        )}
      </div>
      {adding && <ExpenseForm onClose={() => setAdding(false)} />}
      {editing && <ExpenseForm existing={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}
