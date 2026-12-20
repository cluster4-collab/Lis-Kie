import { useMemo, useState } from 'react'
import { addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, startOfMonth, startOfWeek } from 'date-fns'
import { useData } from '../lib/data'
import { agendaItems, stayOn, type AgendaItem } from '../lib/agenda'
import { fmt, iso, todayISO } from '../lib/format'
import { KIND_META } from '../lib/types'
import { EventForm } from '../components/forms/EventForm'
import { tripColor } from '../lib/tripColors'
import { BookingDetail } from '../components/BookingDetail'
import { Seg } from '../components/ui'

export function Calendar() {
  const { bookings, events, trips } = useData()
  const today = todayISO()
  const [month, setMonth] = useState(() => {
    const first = trips.find((t) => t.end_date >= today)
    return startOfMonth(first && first.start_date > today ? new Date(first.start_date) : new Date())
  })
  const [picked, setPicked] = useState(() => {
    const first = trips.find((t) => t.end_date >= today)
    return first && first.start_date > today ? first.start_date : today
  })
  const [view, setView] = useState<'year' | 'month' | 'list'>('month')
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<AgendaItem | null>(null)

  const items = useMemo(() => agendaItems(bookings, events, trips), [bookings, events, trips])
  const byDate = useMemo(() => {
    const m = new Map<string, AgendaItem[]>()
    for (const i of items) m.set(i.date, [...(m.get(i.date) ?? []), i])
    return m
  }, [items])

  const days = eachDayOfInterval({ start: startOfWeek(startOfMonth(month), { weekStartsOn: 1 }), end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }) })
  const pickedItems = byDate.get(picked) ?? []
  const pickedTrip = trips.find((t) => t.start_date <= picked && t.end_date >= picked)
  const pickedStay = stayOn(bookings, picked)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="display text-3xl font-semibold md:text-4xl">{view === 'year' ? format(month, 'yyyy') : format(month, 'MMMM yyyy')}</h1>
        <div className="flex gap-1">
          <button className="btn-ghost px-3" onClick={() => setMonth(addMonths(month, view === 'year' ? -12 : -1))} aria-label="Previous">‹</button>
          <button className="btn-ghost px-3" onClick={() => setMonth(startOfMonth(new Date()))}>Today</button>
          <button className="btn-ghost px-3" onClick={() => setMonth(addMonths(month, view === 'year' ? 12 : 1))} aria-label="Next">›</button>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Seg value={view} onChange={setView} options={[{ value: 'year', label: 'Year' }, { value: 'month', label: 'Month' }, { value: 'list', label: 'List' }]} />
          <button className="btn-primary" onClick={() => setAdding(true)}>+ Add</button>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 text-xs">
        {(['flight', 'airbnb', 'booking', 'swap'] as const).map((k) => <span key={k} className={`chip ${KIND_META[k].tint} ${KIND_META[k].ink}`}>{KIND_META[k].label}</span>)}
        <span className="chip bg-amber-tint text-amber">Payment due</span>
      </div>
      {view !== 'list' && (
        <div className="flex flex-wrap gap-2">
            {trips.filter((t) => t.start_date.slice(0, 4) <= format(month, 'yyyy') && t.end_date.slice(0, 4) >= format(month, 'yyyy')).map((t) => (
              <span key={t.id} className="chip gap-1.5" style={{ background: tripColor(t, trips)!.tint, color: tripColor(t, trips)!.ink }}><span className="h-2 w-2 rounded-full" style={{ background: tripColor(t, trips)!.solid }} />{t.name} · {fmt(t.start_date, 'd MMM')} to {fmt(t.end_date, 'd MMM')}</span>
            ))}
          </div>
      )}

      {view === 'year' ? (
        <div className="space-y-4">

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 12 }, (_, mi) => new Date(month.getFullYear(), mi, 1)).map((m0) => {
              const mdays = eachDayOfInterval({ start: startOfWeek(m0, { weekStartsOn: 1 }), end: endOfWeek(endOfMonth(m0), { weekStartsOn: 1 }) })
              return (
                <div key={m0.getMonth()} className="card p-3">
                  <button className="mb-2 text-sm font-bold hover:text-rose" onClick={() => { setMonth(m0); setView('month') }}>{format(m0, 'MMMM')}</button>
                  <div className="grid grid-cols-7 text-center text-[10px] font-bold text-muted">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, n) => <div key={n}>{d}</div>)}</div>
                  <div className="mt-1 grid grid-cols-7 gap-0.5">
                    {mdays.map((day) => {
                      const key = iso(day)
                      if (!isSameMonth(day, m0)) return <span key={key} />
                      const dayTrip = trips.filter((t) => t.start_date <= key && t.end_date >= key).at(-1)
                      const col = tripColor(dayTrip, trips)
                      const list = byDate.get(key) ?? []
                      return (
                        <button key={key} title={list.map((i) => i.title).join('\n') || undefined}
                          onClick={() => { setPicked(key); setMonth(startOfMonth(day)); setView('month') }}
                          style={col ? { background: col.tint, color: col.ink } : undefined}
                          className={`relative grid aspect-square place-items-center rounded-md text-[11px] font-semibold ${col ? '' : 'hover:bg-grey-tint'} ${key === today ? 'ring-2 ring-ink' : ''}`}>
                          {format(day, 'd')}
                          {list.length > 0 && <span className="absolute bottom-0.5 h-1 w-1 rounded-full" style={{ background: list[0]!.bar }} />}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      ) : view === 'list' ? (
        <div className="card">
          {items.filter((i) => i.date >= today).length === 0 && <p className="text-sm text-muted">Nothing coming up yet.</p>}
          <ul className="divide-y divide-line">
            {items.filter((i) => i.date >= today).map((i, n) => (
              <li key={n} className="flex cursor-pointer items-center gap-4 py-3" onClick={() => setEditing(i)}>
                <span className="w-24 shrink-0 text-sm font-semibold">{fmt(i.date, 'EEE d MMM')}</span>
                <span className="h-8 w-1 rounded-full" style={{ background: i.bar }} />
                <div className="min-w-0 flex-1"><p className="truncate font-semibold">{i.title}{i.time ? ` · ${i.time}` : ''}</p><p className="truncate text-sm text-muted">{i.sub}</p></div>
                <span className={`chip ${i.tint} ${i.ink}`}>{i.badge}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
          <div className="card p-2 sm:p-4">
            <div className="grid grid-cols-7 pb-2 text-center text-[11px] font-bold text-muted">
              {['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].map((d) => <div key={d}>{d}</div>)}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {days.map((day) => {
                const key = iso(day)
                const stay = stayOn(bookings, key)
                const dayTrip = trips.filter((t) => t.start_date <= key && t.end_date >= key).at(-1)
                const col = tripColor(dayTrip, trips)
                const list = byDate.get(key) ?? []
                const inMonth = isSameMonth(day, month)
                return (
                  <button key={key} onClick={() => setPicked(key)}
                    style={col ? { background: col.tint, boxShadow: `inset 0 3px 0 ${col.solid}` } : undefined}
                    title={[dayTrip?.name, stay ? `${KIND_META[stay.kind].label}: ${stay.title}` : ''].filter(Boolean).join(' · ') || undefined}
                    className={`flex min-h-[64px] flex-col items-stretch justify-start rounded-xl p-1 text-left transition sm:min-h-[96px] sm:p-1.5 ${picked === key ? 'ring-2 ring-ink' : 'hover:ring-1 hover:ring-line'} ${inMonth ? '' : 'opacity-40'}`}>
                    <span className={`inline-grid h-6 w-6 place-items-center rounded-full text-xs font-bold ${key === today ? 'bg-rose text-white' : ''}`}>{format(day, 'd')}</span>
                    <div className="mt-0.5 space-y-0.5">
                      {list.slice(0, 3).map((i, n) => (
                        <div key={n} className="truncate rounded-md px-1 py-0.5 text-[10px] font-semibold text-white sm:text-[11px]" style={{ background: i.bar }}>{i.title}</div>
                      ))}
                      {list.length > 3 && <div className="text-[10px] text-muted">+{list.length - 3} more</div>}
                    </div>
                  </button>
                )
              })}
            </div>
          </div>
          <aside className="card h-fit">
            <p className="text-sm font-semibold text-rose-dark">{pickedTrip ? pickedTrip.name : 'No trip planned'}</p>
            <h2 className="text-xl font-extrabold">{fmt(picked, 'EEEE d MMMM')}</h2>
            {pickedStay && <p className="mt-1 text-sm text-muted">Staying at {pickedStay.title}</p>}
            <ul className="mt-4 space-y-3">
              {pickedItems.length === 0 && <li className="text-sm text-muted">Nothing planned.</li>}
              {pickedItems.map((i, n) => (
                <li key={n} className="flex cursor-pointer gap-3" onClick={() => setEditing(i)}>
                  <span className="w-1 shrink-0 rounded-full" style={{ background: i.bar }} />
                  <div><p className="text-xs font-semibold text-muted">{i.time ?? 'All day'}</p><p className="font-semibold">{i.title}</p>{i.sub && <p className="text-sm text-muted">{i.sub}</p>}</div>
                </li>
              ))}
            </ul>
            <button className="btn-ghost mt-4 w-full" onClick={() => setAdding(true)}>+ Add to this day</button>
          </aside>
        </div>
      )}

      {adding && <EventForm date={picked} onClose={() => setAdding(false)} />}
      {editing?.event && <EventForm existing={editing.event} onClose={() => setEditing(null)} />}
      {editing?.booking && <BookingDetail booking={editing.booking} onClose={() => setEditing(null)} />}
    </div>
  )
}
