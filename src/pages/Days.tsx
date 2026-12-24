import { useMemo, useState } from 'react'
import { addDays, format, parseISO, subDays } from 'date-fns'
import { AlertTriangle, CheckCircle2, ExternalLink, Info, XCircle } from 'lucide-react'
import { useData, usePeople } from '../lib/data'
import { supabase } from '../lib/supabase'
import { fmt, todayISO } from '../lib/format'
import {
  CLOSE_AT, LIMIT, WINDOW, ZONE_LABEL, dayMap, earliestFit, rolling, usDaysPerYearPeak, usVisits, statusOf, stayChecks,
  type DayRecord, type RollingPoint, type StayCheck, type Status, type Zone,
} from '../lib/residency'
import { Empty } from '../components/ui'
import { TaxResidency } from '../components/TaxResidency'

const SERIES: { zone: Zone; color: string }[] = [
  { zone: 'schengen', color: '#257de0' },
  { zone: 'cyprus', color: '#f47230' },
]

const STATUS: Record<Status, { label: string; cls: string; Icon: typeof CheckCircle2 }> = {
  fine: { label: "You're fine", cls: 'bg-[#e6f6e9] text-[#006c10]', Icon: CheckCircle2 },
  close: { label: 'Cutting it close', cls: 'bg-[#fff3d6] text-[#7a5200]', Icon: AlertTriangle },
  over: { label: 'Over the limit', cls: 'bg-[#fde4e4] text-[#a51f20]', Icon: XCircle },
}

function EstaCard({ days, year }: { days: DayRecord[]; year: number }) {
  const { settings, reload } = useData()
  const people = usePeople()
  const r = settings.residency ?? {}
  const yFrom = `${year}-01-01`, yTo = `${year}-12-31`
  const visits = usVisits(days).filter((v) => v.exit >= yFrom && v.entry <= yTo)
  const worst: Status | null = visits.length ? (visits.some((v) => v.status === 'over') ? 'over' : visits.some((v) => v.status === 'close') ? 'close' : 'fine') : null
  const longest = visits.reduce((m, v) => Math.max(m, v.span), 0)
  const peak = usDaysPerYearPeak(days, yFrom, yTo)
  const lastExit = visits.at(-1)?.exit
  async function setExpiry(name: string, date: string) {
    const esta = { ...(r.esta ?? {}) }
    if (date) esta[name] = date; else delete esta[name]
    await supabase.from('settings').update({ residency: { ...r, esta } }).eq('id', 1)
    await reload()
  }
  return (
    <div className="card md:col-span-2 xl:col-span-1">
      <div className="flex items-start gap-2">
        <p className="text-sm font-semibold text-muted">United States · ESTA</p>
        {worst && <span className="ml-auto"><StatusPill status={worst} small /></span>}
      </div>
      {visits.length ? (<>
        <p className="mt-1 text-4xl font-extrabold">{longest}<span className="text-base font-semibold text-muted"> of {LIMIT} days, longest visit</span></p>
        <ul className="mt-3 space-y-2 text-sm">
          {visits.map((v) => (
            <li key={v.entry} className="rounded-2xl bg-grey-tint px-3 py-2">
              <div className="flex items-center gap-2">
                <b className="min-w-0 flex-1 truncate">{v.trips.map((t) => t.name).join(' + ') || 'US visit'}</b>
                <span className="tabular-nums">{v.span} days</span>
              </div>
              <p className="text-xs text-muted">{fmt(v.entry, 'd MMM')} to {fmt(v.exit, 'd MMM yyyy')}{v.sideTrips.length ? ` · includes ${v.sideTrips.map((t) => t.name).join(', ')}, which doesn't restart the 90 days` : ''}</p>
              {v.status !== 'fine' && <p className={`mt-1 text-xs font-semibold ${v.status === 'over' ? 'text-[#a51f20]' : 'text-[#7a5200]'}`}>{v.status === 'over' ? `Over: leave by ${fmt(v.leaveBy, 'EEE d MMM')} (day ${LIMIT}).` : `Only ${LIMIT - v.span} days to spare. Last day allowed is ${fmt(v.leaveBy, 'EEE d MMM')}.`}</p>}
            </li>
          ))}
        </ul>
        {peak.days > 180 && <p className="mt-2 text-xs font-semibold text-[#7a5200]">{peak.days} US days in the 12 months to {fmt(peak.end, 'd MMM')}. That's legal visit by visit, but border officers may question you if you spend more than about half the year in the US.</p>}
      </>) : <p className="mt-2 text-sm text-muted">No US visits in {year}.</p>}
      <div className="mt-3 space-y-1.5 rounded-2xl bg-grey-tint p-3 text-xs">
        <p className="font-bold">ESTA expiry dates</p>
        {people.map((name) => {
          const exp = r.esta?.[name] ?? ''
          const short = exp && lastExit && exp < lastExit
          return (
            <label key={name} className="flex flex-wrap items-center gap-2">
              <span className="w-10 font-semibold">{name}</span>
              <input type="date" className="rounded-lg border border-line bg-white px-2 py-1" defaultValue={exp} onBlur={(e) => e.target.value !== exp && setExpiry(name, e.target.value)} />
              {short ? <span className="font-semibold text-[#a51f20]">Runs out before your last US visit ends. Renew before you fly.</span> : !exp ? <span className="text-muted">Not added yet</span> : null}
            </label>
          )
        })}
        <p className="text-muted">An ESTA lasts 2 years, or until your passport expires if that's sooner. A new passport needs a new ESTA.</p>
      </div>
      <p className="mt-3 text-xs text-muted">ESTA allows up to {LIMIT} days per visit, with no extensions. A short trip to Canada, Mexico or a nearby island doesn't restart the clock. Check US government rules before you travel.</p>
    </div>
  )
}

const SCENARIO_KEY = 'lk-cyprus-schengen'
const CYPRUS_JOIN = '2027-07-01'

export function StatusPill({ status, small }: { status: Status; small?: boolean }) {
  const s = STATUS[status]
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full font-bold ${s.cls} ${small ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-sm'}`}>
      <s.Icon size={small ? 14 : 16} strokeWidth={2.4} /> {s.label}
    </span>
  )
}

export function Days() {
  const { trips, settings, reload } = useData()
  const resident = settings.residency?.cy_resident !== false
  async function setResident(v: boolean) {
    await supabase.from('settings').update({ residency: { ...(settings.residency ?? {}), cy_resident: v } }).eq('id', 1)
    await reload()
  }
  const today = todayISO()
  const years = useMemo(() => {
    const ys = new Set<number>([Number(today.slice(0, 4))])
    for (const t of trips) { ys.add(Number(t.start_date.slice(0, 4))); ys.add(Number(t.end_date.slice(0, 4))) }
    return [...ys].sort()
  }, [trips, today])
  const [year, setYear] = useState(() => {
    const now = Number(today.slice(0, 4))
    const next = trips.find((t) => t.end_date >= today)
    return trips.some((t) => t.start_date.startsWith(String(now)) || t.end_date.startsWith(String(now))) || !next ? now : Number(next.start_date.slice(0, 4))
  })
  const [joins, setJoins] = useState(() => localStorage.getItem(SCENARIO_KEY) === '1')
  const toggleJoins = () => { const v = !joins; setJoins(v); localStorage.setItem(SCENARIO_KEY, v ? '1' : '0') }

  const yFrom = `${year}-01-01`, yTo = `${year}-12-31`
  const from = `${year - 5}-03-01`
  const to = `${year + 1}-04-05`
  const days = useMemo(() => dayMap(trips, from, to, { cyprusSchengenFrom: joins && !resident ? CYPRUS_JOIN : null }), [trips, from, to, joins, resident])
  const inYear = days.filter((d) => d.date >= yFrom && d.date <= yTo)

  const yearTrips = trips.filter((t) => t.end_date >= yFrom && t.start_date <= yTo)

  const unplanned = inYear.filter((d) => d.unplanned)
  const gaps: [string, string][] = []
  for (const d of unplanned) {
    const last = gaps.at(-1)
    if (last && format(addDays(parseISO(last[1]), 1), 'yyyy-MM-dd') === d.date) last[1] = d.date
    else gaps.push([d.date, d.date])
  }
  const allZones = SERIES.map(({ zone, color }) => {
    const r = rolling(days, zone)
    const pts = r.filter((p) => p.date >= yFrom && p.date <= yTo)
    const peak = pts.reduce((m, p) => (p.used > m.used ? p : m), { date: yFrom, used: 0 })
    const now = r.find((p) => p.date === today)?.used ?? null
    const stays = stayChecks(yearTrips, days, zone).filter((s) => s.trip.end_date >= yFrom)
    return { zone, color, pts, peak, now, stays, any: pts.some((p) => p.used > 0) }
  })

  const zones = allZones.filter((z) => !(resident && z.zone === 'cyprus'))

  const months = Array.from({ length: 12 }, (_, m) => {
    const mm = `${year}-${String(m + 1).padStart(2, '0')}`
    const ds = inYear.filter((d) => d.date.startsWith(mm))
    const c = (z: Zone) => ds.filter((d) => d.zones.has(z)).length
    return { mm, uk: c('uk'), schengen: c('schengen'), cyprus: c('cyprus'), za: c('south-africa'), us: c('usa'), other: c('other') + c('ireland'), unplanned: c('unplanned') }
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <p className="eyebrow">Stay summary</p>
          <h1 className="display text-3xl font-semibold md:text-4xl">Days in country</h1>
          <p className="mt-1 text-sm text-muted">Worked out from your trip dates. You have no home base, so days without a trip show as not planned yet.</p>
        </div>
        <div className="ml-auto flex items-center gap-1">
          <button className="btn-ghost px-3" disabled={year <= years[0]!} onClick={() => setYear(year - 1)} aria-label="Previous year">‹</button>
          <span className="w-16 text-center text-lg font-bold">{year}</span>
          <button className="btn-ghost px-3" disabled={year >= years.at(-1)!} onClick={() => setYear(year + 1)} aria-label="Next year">›</button>
        </div>
      </div>

      {!trips.length ? <Empty title="No trips yet">Add your trips and this page counts your days in the UK, Cyprus, South Africa and the Schengen area.</Empty> : (<>
        {unplanned.length > 0 && (
          <div className="card flex flex-wrap items-center gap-3 border-[#fbb315]/50 bg-[#fffaf0]">
            <AlertTriangle size={20} className="shrink-0 text-[#b07800]" />
            <p className="min-w-0 flex-1 text-sm"><b>{unplanned.length} {unplanned.length === 1 ? 'day' : 'days'} in {year} with no trip yet:</b> {gaps.map(([a, b]) => a === b ? fmt(a, 'd MMM') : `${fmt(a, 'd MMM')} to ${fmt(b, 'd MMM')}`).join(', ')}. Add trips for them so every count below is right.</p>
          </div>
        )}

        <TaxResidency days={days} year={year} />

        <div>
          <h2 className="text-xl font-bold">Visa and stay limits</h2>
          <p className="text-sm text-muted">{resident ? 'How long a UK passport lets you stay in the Schengen area and, on an ESTA, the US. As residents, you have no limit in Cyprus.' : 'How long a UK passport lets you stay. Schengen and Cyprus are counted separately.'}</p>
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {allZones.map((z) => z.zone === 'cyprus' && resident
            ? <ResidentCard key={z.zone} onChange={setResident} />
            : <ZoneCard key={z.zone} z={z} year={year} joins={joins} resident={resident} onResident={setResident} />)}
          <EstaCard days={days} year={year} />
        </div>

        <div className="card">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <h2 className="text-lg font-bold">Days used in the last 180</h2>
              <p className="text-sm text-muted">Each point is how many of the previous 180 days you'd have spent there. Stay at or under {LIMIT}.</p>
            </div>
            <div className="ml-auto flex gap-4 text-sm font-semibold">
              {zones.filter((z) => z.any).map((z) => <span key={z.zone} className="flex items-center gap-2"><span className="h-[3px] w-5 rounded-full" style={{ background: z.color }} />{ZONE_LABEL[z.zone]}</span>)}
            </div>
          </div>
          <RollingChart series={zones} year={year} today={today} what={resident ? 'Schengen' : 'Schengen or Cyprus'} />
        </div>

        <div className="card">
          <h2 className="text-lg font-bold">Stay by stay</h2>
          <p className="text-sm text-muted">Every stay in {year} that counts toward a {LIMIT}-in-{WINDOW} limit.</p>
          {zones.every((z) => !z.stays.length) ? <p className="mt-4 text-sm text-muted">No {resident ? 'Schengen' : 'Schengen or Cyprus'} stays in {year}.</p> : (
            <ul className="mt-4 divide-y divide-line">
              {zones.flatMap((z) => z.stays.map((s) => ({ ...s, color: z.color }))).sort((a, b) => a.trip.start_date.localeCompare(b.trip.start_date)).map((s) => {
                return (
                  <li key={s.trip.id + s.zone} className="flex flex-wrap items-center gap-3 py-3">
                    <span className="h-10 w-1.5 rounded-full" style={{ background: s.color }} />
                    <div className="min-w-0 flex-1">
                      <p className="font-bold">{s.trip.name}{s.trip.name !== ZONE_LABEL[s.zone] && <span className="font-semibold text-muted"> · {ZONE_LABEL[s.zone]}</span>}</p>
                      <p className="text-sm text-muted">{fmt(s.trip.start_date, 'd MMM')} to {fmt(s.trip.end_date, 'd MMM yyyy')} · {s.days} days · peaks at {s.peak} of {LIMIT} on {fmt(s.peakDate, 'd MMM')}</p>
                      {s.firstOver ? (
                        <p className="mt-1 text-sm font-semibold text-[#a51f20]">{overAdvice(s, days)}</p>
                      ) : s.status === 'close' ? (
                        <p className="mt-1 text-sm font-semibold text-[#7a5200]">Only {LIMIT - s.peak} {LIMIT - s.peak === 1 ? 'day' : 'days'} to spare.{LIMIT - s.peak <= 3 ? ' A delayed flight could tip you over.' : ''}</p>
                      ) : null}
                    </div>
                    <StatusPill status={s.status} small />
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <div className="card overflow-x-auto">
          <h2 className="text-lg font-bold">Month by month</h2>
          <table className="mt-3 w-full min-w-[620px] text-sm">
            <thead><tr className="text-left text-muted"><th className="py-2 font-semibold">Month</th><th className="text-right font-semibold">UK</th><th className="text-right font-semibold">Schengen</th><th className="text-right font-semibold">Cyprus</th><th className="text-right font-semibold">South Africa</th><th className="text-right font-semibold">USA</th><th className="text-right font-semibold">Elsewhere</th><th className="text-right font-semibold">Not planned</th></tr></thead>
            <tbody>
              {months.map((m) => (
                <tr key={m.mm} className="border-t border-line">
                  <td className="py-2 font-semibold">{fmt(m.mm + '-01', 'MMMM')}</td>
                  {[m.uk, m.schengen, m.cyprus, m.za, m.us, m.other, m.unplanned].map((v, i) => <td key={i} className={`text-right tabular-nums ${v ? '' : 'text-muted'}`}>{v || '–'}</td>)}
                </tr>
              ))}
              <tr className="border-t-2 border-ink font-bold">
                <td className="py-2">Total</td>
                {(['uk', 'schengen', 'cyprus', 'za', 'us', 'other', 'unplanned'] as const).map((k) => <td key={k} className="text-right tabular-nums">{months.reduce((s, m) => s + m[k], 0)}</td>)}
              </tr>
            </tbody>
          </table>
          <p className="mt-2 text-xs text-muted">Calendar months; the tax years above use each country's own dates. A travel day counts in both places, so totals can add up to more than the days in the year.</p>
        </div>

        <div className="card space-y-3">
          <div className="flex items-start gap-3">
            <Info size={20} className="mt-0.5 shrink-0 text-[#257de0]" />
            <div className="space-y-2 text-sm">
              <p className="font-bold">How this is counted, and why it's only a guide</p>
              <p>On a UK passport you can spend up to {LIMIT} days in any {WINDOW}-day period in the Schengen area, added up across all Schengen countries. Any part of a day counts as a full day, so arrival and departure days both count.</p>
              <p>Cyprus is in the EU but not yet in Schengen, and aims to join in 2027 (1 July 2027 is the target, not confirmed). {resident ? 'As Cyprus residents, your days in Cyprus don\'t count toward the Schengen limit, before or after Cyprus joins. Only days in other Schengen countries do.' : `Visitors get a separate ${LIMIT}-in-${WINDOW} count in Cyprus, and Cyprus days don't use up Schengen days.`}</p>
              <p>The EU's Entry/Exit System now records UK passports at Schengen borders, so overstays are spotted automatically. ETIAS, a €20 online travel permit, is expected in 2027. Cyprus isn't on the Entry/Exit System but will need ETIAS.</p>
              <p>"Cutting it close" means {CLOSE_AT} days or more. Dates come from your trips, so keep trip start and end dates matched to your real flights. Check the official rules before you book.</p>
              <div className="flex flex-wrap gap-2 pt-1">
                <a className="chip gap-1" href="https://www.gov.uk/entry-exit-system" target="_blank" rel="noreferrer">GOV.UK: Entry/Exit System <ExternalLink size={12} /></a>
                <a className="chip gap-1" href="https://www.gov.uk/foreign-travel-advice/cyprus/entry-requirements" target="_blank" rel="noreferrer">GOV.UK: Cyprus entry rules <ExternalLink size={12} /></a>
              </div>
            </div>
          </div>
          {!resident && <label className="flex cursor-pointer items-center gap-3 rounded-2xl bg-sand p-3 text-sm">
            <input type="checkbox" checked={joins} onChange={toggleJoins} className="h-4 w-4 accent-[#e0475b]" />
            <span><b>What if Cyprus joins Schengen on 1 July 2027?</b> From then on, Cyprus days count as Schengen days.</span>
          </label>}
        </div>
      </>)}
    </div>
  )
}

function overAdvice(s: StayCheck, days: DayRecord[]): string {
  const leave = format(subDays(parseISO(s.firstOver!), 1), 'yyyy-MM-dd')
  const parts = [`Over from ${fmt(s.firstOver!, 'd MMM')}.`]
  if (leave >= s.trip.start_date) parts.push(`On these dates you'd need to leave by ${fmt(leave, 'EEE d MMM')}.`)
  if (s.days > LIMIT) parts.push(`At ${s.days} days the stay is longer than ${LIMIT} on its own, so it needs to be shorter.`)
  else {
    const fit = earliestFit(days, s.zone, s.trip.start_date, s.days, (d) => d.trips.includes(s.trip))
    if (fit) parts.push(`To keep all ${s.days} days, arrive on ${fmt(fit, 'EEE d MMM yyyy')} or later.`)
  }
  return parts.join(' ')
}

type ZoneSummary = { zone: Zone; color: string; pts: RollingPoint[]; peak: RollingPoint; now: number | null; stays: ReturnType<typeof stayChecks>; any: boolean }

function ResidentCard({ onChange }: { onChange: (v: boolean) => void }) {
  return (
    <div className="card">
      <div className="flex items-start gap-2">
        <p className="text-sm font-semibold text-muted">Cyprus</p>
        <span className="ml-auto"><StatusPill status="fine" small /></span>
      </div>
      <p className="mt-1 text-2xl font-extrabold">Residents, no day limit</p>
      <p className="mt-2 text-sm">You hold Cyprus residency, so the {LIMIT}-in-{WINDOW} visitor limit doesn't apply in Cyprus. Keep your residence permits valid and carry them when you travel.</p>
      <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-muted"><input type="checkbox" className="h-4 w-4 accent-[#e0475b]" checked onChange={() => onChange(false)} /> We hold Cyprus residency</label>
    </div>
  )
}

function ZoneCard({ z, year, joins, resident, onResident }: { z: ZoneSummary; year: number; joins: boolean; resident: boolean; onResident: (v: boolean) => void }) {
  const status = statusOf(z.peak.used)
  const firstOver = z.stays.find((s) => s.firstOver)?.firstOver
  return (
    <div className="card">
      <div className="flex items-start gap-2">
        <p className="text-sm font-semibold text-muted">{ZONE_LABEL[z.zone]} · {LIMIT} in {WINDOW}</p>
        {z.any && <span className="ml-auto"><StatusPill status={status} small /></span>}
      </div>
      {z.any ? (<>
        <p className="mt-1 text-4xl font-extrabold">{z.peak.used}<span className="text-base font-semibold text-muted"> of {LIMIT} at most</span></p>
        <p className="mt-2 text-sm">Busiest point in {year}: <b>{fmt(z.peak.date, 'd MMM')}</b>{z.now !== null && <> · today <b>{z.now}</b></>}</p>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-grey-tint">
          <div className="h-full rounded-full" style={{ width: `${Math.min(100, (z.peak.used / LIMIT) * 100)}%`, background: z.color }} />
        </div>
        <p className="mt-3 text-xs text-muted">
          {firstOver ? `Your plan goes over on ${fmt(firstOver, 'd MMM')}. See the stay list below for the date to leave by.`
            : status === 'close' ? `Only ${LIMIT - z.peak.used} ${LIMIT - z.peak.used === 1 ? 'day' : 'days'} to spare at the tightest point.`
            : `Plenty of room: ${LIMIT - z.peak.used} days spare at the tightest point.`}
        </p>
      </>) : (
        <p className="mt-2 text-sm text-muted">{z.zone === 'cyprus' && joins ? 'Counted as Schengen from 1 July 2027 in this view.' : `No days here in ${year}, so all ${LIMIT} are free.`}</p>
      )}
      {z.zone === 'cyprus' && !resident && (
        <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-muted"><input type="checkbox" className="h-4 w-4 accent-[#e0475b]" checked={false} onChange={() => onResident(true)} /> We hold Cyprus residency</label>
      )}
    </div>
  )
}

function RollingChart({ series, year, today, what }: { series: ZoneSummary[]; year: number; today: string; what: string }) {
  const [hover, setHover] = useState<number | null>(null)
  const shown = series.filter((s) => s.any)
  const n = shown[0]?.pts.length ?? 0
  if (!shown.length || !n) return <p className="mt-4 text-sm text-muted">No {what} days in {year}.</p>
  const narrow = typeof window !== 'undefined' && window.innerWidth < 640
  const W = narrow ? 420 : 960, H = narrow ? 280 : 260, L = 36, R = 12, T = 12, B = 28
  const max = Math.max(100, ...shown.map((s) => s.peak.used + 5))
  const x = (i: number) => L + (i / (n - 1)) * (W - L - R)
  const y = (v: number) => T + (1 - v / max) * (H - T - B)
  const start = parseISO(`${year}-01-01`)
  const ticks = Array.from({ length: 12 }, (_, m) => {
    const d = new Date(year, m, 1)
    return { i: Math.round((d.getTime() - start.getTime()) / 864e5), label: format(d, 'MMM') }
  })
  const todayIdx = shown[0]!.pts.findIndex((p) => p.date === today)
  const path = (pts: RollingPoint[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.used).toFixed(1)}`).join('')
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - r.left) / r.width) * W
    setHover(Math.max(0, Math.min(n - 1, Math.round(((px - L) / (W - L - R)) * (n - 1)))))
  }
  const hx = hover !== null ? x(hover) : 0
  return (
    <div className="relative mt-4">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full touch-pan-y" onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label="Days used in the last 180, through the year">
        {[0, 30, 60, 90, 120, 150].filter((v) => v <= max).map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={v === LIMIT ? '#dc3c3d' : '#ececec'} strokeWidth={v === LIMIT ? 1.5 : 1} strokeDasharray={v === LIMIT ? '6 4' : undefined} />
            <text x={L - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#717171">{v}</text>
          </g>
        ))}
        <rect x={L} y={y(LIMIT)} width={W - L - R} height={y(CLOSE_AT) - y(LIMIT)} fill="#fbb315" opacity="0.08" />
        <text x={W - R} y={y(LIMIT) - 6} textAnchor="end" fontSize="11" fontWeight="700" fill="#a51f20">Limit {LIMIT}</text>
        {ticks.filter((_, m) => !narrow || m % 2 === 0).map((t) => <text key={t.label} x={x(t.i)} y={H - 8} fontSize="11" fill="#717171">{t.label}</text>)}
        {todayIdx >= 0 && <line x1={x(todayIdx)} x2={x(todayIdx)} y1={T} y2={H - B} stroke="#222" strokeDasharray="2 3" />}
        {shown.map((s) => <path key={s.zone} d={path(s.pts)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" />)}
        {hover !== null && <>
          <line x1={hx} x2={hx} y1={T} y2={H - B} stroke="#b0b0b0" />
          {shown.map((s) => <circle key={s.zone} cx={hx} cy={y(s.pts[hover]!.used)} r={4.5} fill={s.color} stroke="#fff" strokeWidth={2} />)}
        </>}
      </svg>
      {hover !== null && (
        <div className="pointer-events-none absolute top-0 rounded-2xl bg-white px-3 py-2 text-xs shadow-soft ring-1 ring-line"
          style={{ left: `${(hx / W) * 100}%`, transform: hx > W * 0.7 ? 'translateX(calc(-100% - 12px))' : 'translateX(12px)' }}>
          <p className="font-bold">{fmt(shown[0]!.pts[hover]!.date, 'EEE d MMM yyyy')}</p>
          {shown.map((s) => (
            <p key={s.zone} className="mt-1 flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: s.color }} />{ZONE_LABEL[s.zone]}: <b>{s.pts[hover]!.used}</b> of {LIMIT}</p>
          ))}
        </div>
      )}
    </div>
  )
}

