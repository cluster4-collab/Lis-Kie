import { useState } from 'react'
import { CircleHelp, Home, Plane } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/data'
import { fmt } from '../lib/format'
import type { Residency } from '../lib/types'
import { busiestOther, countryDays, ukTaxYear, zaTaxYear, type DayRecord } from '../lib/residency'

// Guides only. Rules as checked in Dec 2026:
// UK: Statutory Residence Test, tax year 6 Apr to 5 Apr, a day counts if you're in the UK at midnight.
// South Africa: physical presence test, tax year 1 Mar to end Feb: more than 91 days this year and in each of
//   the 5 previous years, and more than 915 days in total over those 5 years. Part of a day counts.
// Cyprus: calendar tax year. 183-day rule, or the 60-day rule (60+ days, no more than 183 days in any other
//   single country, a Cyprus job, business or directorship, and a Cyprus home kept all year).

type Verdict = 'resident' | 'not' | 'depends'

const VERDICT: Record<Verdict, { label: string; cls: string; Icon: typeof Home }> = {
  resident: { label: 'Likely resident', cls: 'bg-ink text-white', Icon: Home },
  not: { label: 'Likely not resident', cls: 'bg-grey-tint text-ink ring-1 ring-line', Icon: Plane },
  depends: { label: 'Depends', cls: 'bg-sand text-ink ring-1 ring-sand-dark', Icon: CircleHelp },
}

function VerdictPill({ v }: { v: Verdict }) {
  const s = VERDICT[v]
  return <span className={`inline-flex shrink-0 items-center whitespace-nowrap gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${s.cls}`}><s.Icon size={13} strokeWidth={2.4} />{s.label}</span>
}

function Check({ ok, children }: { ok: boolean | null; children: React.ReactNode }) {
  return (
    <li className="flex gap-2">
      <span className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full text-[10px] font-bold ${ok === null ? 'bg-grey-tint text-muted' : ok ? 'bg-[#e6f6e9] text-[#006c10]' : 'bg-[#fde4e4] text-[#a51f20]'}`}>{ok === null ? '?' : ok ? '✓' : '✕'}</span>
      <span>{children}</span>
    </li>
  )
}

function Toggle({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-2">
      <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#e0475b]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  )
}

// UK sufficient ties test: ties needed by day count, for people UK resident in any of the previous 3 tax years
// ("leavers") and for those who were not ("arrivers").
function tiesNeeded(days: number, leaver: boolean): number {
  if (days < 46) return leaver ? 4 : 99
  if (days <= 90) return leaver ? 3 : 4
  if (days <= 120) return leaver ? 2 : 3
  return leaver ? 1 : 2
}

export function TaxResidency({ days, year }: { days: DayRecord[]; year: number }) {
  const { settings, prices, reload } = useData()
  const r: Residency = settings.residency ?? {}
  const [saving, setSaving] = useState(false)
  async function update(next: Residency) {
    setSaving(true)
    await supabase.from('settings').update({ residency: next }).eq('id', 1)
    await reload()
    setSaving(false)
  }
  const label = (c: string) => c === 'uk' ? 'the UK' : c === 'usa' ? 'the United States' : c.startsWith('place:') ? c.slice(6) : prices.find((p) => p.key === c)?.label ?? c
  const firstDay = days[0]?.date ?? ''

  // UK
  const [ukFrom, ukTo, ukLabel] = ukTaxYear(year)
  const uk = countryDays(days, 'uk', ukFrom, ukTo)
  const leaver = r.uk_prior_resident !== false
  const ukPrev = [1, 2].map((k) => {
    const [f, t, l] = ukTaxYear(year - k)
    const entered = r.uk_years?.[String(year - k)]
    return { key: String(year - k), label: l, days: entered ?? countryDays(days, 'uk', f, t), entered: entered !== undefined }
  })
  const prevUk = ukPrev.map((y) => y.days)
  const other = busiestOther(days, 'uk', ukFrom, ukTo)
  const ties = {
    family: !!r.uk_ties?.family, accommodation: !!r.uk_ties?.accommodation, work: !!r.uk_ties?.work,
    ninety: prevUk.some((n) => n > 90),
    country: leaver && (!other || uk >= other.days),
  }
  const tieCount = Object.values(ties).filter(Boolean).length
  const need = tiesNeeded(uk, leaver)
  const ukVerdict: Verdict = uk >= 183 ? 'resident' : (leaver ? uk < 16 : uk < 46) ? 'not' : tieCount >= need ? 'resident' : 'not'

  // South Africa
  const zaEnd = year + 1
  const [zaFrom, zaTo, zaLabel] = zaTaxYear(zaEnd)
  const za = countryDays(days, 'south-africa', zaFrom, zaTo)
  const zaPrev = [1, 2, 3, 4, 5].map((k) => {
    const [f, t, l] = zaTaxYear(zaEnd - k)
    const entered = r.za_years?.[String(zaEnd - k)]
    const fromTrips = f >= firstDay ? countryDays(days, 'south-africa', f, t) : 0
    return { end: zaEnd - k, label: l, days: entered ?? fromTrips, entered: entered !== undefined }
  })
  const zaTotal = zaPrev.reduce((s, y) => s + y.days, 0)
  const zaVerdict: Verdict = za > 91 && zaPrev.every((y) => y.days > 91) && zaTotal > 915 ? 'resident' : 'not'

  // Cyprus
  const cyFrom = `${year}-01-01`, cyTo = `${year}-12-31`
  const cy = countryDays(days, 'cyprus', cyFrom, cyTo)
  const cyOther = busiestOther(days, 'cyprus', cyFrom, cyTo)
  const sixty = { days: cy >= 60, other: !cyOther || cyOther.days <= 183, work: !!r.cy_ties?.work, home: !!r.cy_ties?.home }
  const cyVerdict: Verdict = cy > 183 ? 'resident' : Object.values(sixty).every(Boolean) ? 'resident' : sixty.days && sixty.other ? 'depends' : 'not'

  // United States: substantial presence test, calendar year
  const usYear = (y: number) => {
    const entered = r.us_years?.[String(y)]
    return { key: String(y), label: String(y), days: entered ?? countryDays(days, 'usa', `${y}-01-01`, `${y}-12-31`), entered: entered !== undefined }
  }
  const us = countryDays(days, 'usa', `${year}-01-01`, `${year}-12-31`)
  const usPrev = [usYear(year - 1), usYear(year - 2)]
  const usWeighted = us + usPrev[0]!.days / 3 + usPrev[1]!.days / 6
  const usMeets = us >= 31 && usWeighted >= 183
  const usVerdict: Verdict = usMeets ? (us < 183 ? 'depends' : 'resident') : 'not'

  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-xl font-bold">Tax residency</h2>
        <p className="text-sm text-muted">Each country counts over its own tax year. These are guides only: check your position with your accountant.</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {/* UK */}
        <div className="card space-y-3">
          <div className="flex items-start gap-2">
            <p className="text-sm font-semibold text-muted">UK · {ukLabel}</p>
            <span className="ml-auto"><VerdictPill v={ukVerdict} /></span>
          </div>
          <p className="text-4xl font-extrabold">{uk}<span className="text-base font-semibold text-muted"> days</span></p>
          <p className="text-xs text-muted">6 Apr {year} to 5 Apr {year + 1}. Statutory Residence Test: a day counts if you're in the UK at midnight.</p>
          <ul className="space-y-1.5 text-sm">
            {uk >= 183 ? <Check ok>183 days or more, so you're UK resident automatically.</Check> : (leaver ? uk < 16 : uk < 46) ? <Check ok={false}>Fewer than {leaver ? 16 : 46} days, so automatically not UK resident (if you don't work full time in the UK).</Check> : (<>
              <li className="text-sm">With {uk} days, you're UK resident if you have <b>{need} or more</b> UK ties. You have <b>{tieCount}</b>:</li>
              <Check ok={ties.ninety}>90-day tie: more than 90 UK days in {ukTaxYear(year - 1)[2]} or {ukTaxYear(year - 2)[2]} ({prevUk[0]} and {prevUk[1]} days)</Check>
              {leaver && <Check ok={ties.country}>Country tie: more days in the UK than in any other single country{other ? ` (next is ${label(other.country)}, ${other.days})` : ''}</Check>}
              <Check ok={ties.accommodation}>Accommodation tie: a UK home available for 91+ days that you use at least one night</Check>
              <Check ok={ties.family}>Family tie: a UK-resident spouse, partner or child under 18</Check>
              <Check ok={ties.work}>Work tie: 40+ days doing more than 3 hours' work in the UK</Check>
            </>)}
          </ul>
          <div className="space-y-1.5 rounded-2xl bg-grey-tint p-3 text-xs">
            <p className="font-bold">Your answers {saving && <span className="font-normal text-muted">· saving…</span>}</p>
            <Toggle checked={leaver} onChange={(v) => update({ ...r, uk_prior_resident: v })}>UK resident in at least one of the 3 previous tax years</Toggle>
            <Toggle checked={ties.accommodation} onChange={(v) => update({ ...r, uk_ties: { ...r.uk_ties, accommodation: v } })}>We have UK accommodation we use</Toggle>
            <Toggle checked={ties.family} onChange={(v) => update({ ...r, uk_ties: { ...r.uk_ties, family: v } })}>Spouse, partner or child under 18 is UK resident</Toggle>
            <Toggle checked={ties.work} onChange={(v) => update({ ...r, uk_ties: { ...r.uk_ties, work: v } })}>40+ days working in the UK</Toggle>
          </div>
          <YearInputs title="UK days in earlier tax years" hint="For the 90-day tie. Add them if you spent time in the UK before your trips in the app."
            years={ukPrev} onSave={(next) => update({ ...r, uk_years: next })} current={r.uk_years} cols={2} />
        </div>

        {/* Cyprus */}
        <div className="card space-y-3">
          <div className="flex items-start gap-2">
            <p className="text-sm font-semibold text-muted">Cyprus · {year}</p>
            <span className="ml-auto"><VerdictPill v={cyVerdict} /></span>
          </div>
          <p className="text-4xl font-extrabold">{cy}<span className="text-base font-semibold text-muted"> days</span></p>
          <p className="text-xs text-muted">1 Jan to 31 Dec. Arrival day counts as a Cyprus day, departure day doesn't.</p>
          <ul className="space-y-1.5 text-sm">
            <Check ok={cy > 183}>183-day rule: more than 183 days in Cyprus{cy > 183 ? ', so you qualify on this alone' : ` (${cy} of 184)`}</Check>
            <li className="pt-1 font-semibold">Or the 60-day rule, which needs all of these:</li>
            <Check ok={sixty.days}>At least 60 days in Cyprus ({cy})</Check>
            <Check ok={sixty.other}>No more than 183 days in any other single country{cyOther ? ` (most is ${label(cyOther.country)}, ${cyOther.days} days)` : ''}</Check>
            <Check ok={sixty.work}>A Cyprus job, business or directorship of a Cyprus-resident company all year</Check>
            <Check ok={sixty.home}>A home in Cyprus kept for the year (your accountant confirmed Airbnb stays count)</Check>
          </ul>
          <div className="space-y-1.5 rounded-2xl bg-grey-tint p-3 text-xs">
            <p className="font-bold">Your answers</p>
            <Toggle checked={sixty.work} onChange={(v) => update({ ...r, cy_ties: { ...r.cy_ties, work: v } })}>Cyprus job, business or directorship for the whole year</Toggle>
            <Toggle checked={sixty.home} onChange={(v) => update({ ...r, cy_ties: { ...r.cy_ties, home: v } })}>Cyprus home for the year (Airbnb counts, per our accountant)</Toggle>
          </div>
          <p className="text-xs text-muted">Before 2026 the 60-day rule also needed you not to be tax resident anywhere else. Advisers report that condition was dropped from 1 Jan 2026; confirm it applies to you.</p>
        </div>

        {/* South Africa */}
        <div className="card space-y-3">
          <div className="flex items-start gap-2">
            <p className="text-sm font-semibold text-muted">South Africa · {zaLabel}</p>
            <span className="ml-auto"><VerdictPill v={zaVerdict} /></span>
          </div>
          <p className="text-4xl font-extrabold">{za}<span className="text-base font-semibold text-muted"> days</span></p>
          <p className="text-xs text-muted">{fmt(zaFrom, 'd MMM yyyy')} to {fmt(zaTo, 'd MMM yyyy')}. Physical presence test: part of a day counts.</p>
          <ul className="space-y-1.5 text-sm">
            <Check ok={za > 91}>More than 91 days this tax year ({za})</Check>
            <Check ok={zaPrev.every((y) => y.days > 91)}>More than 91 days in each of the 5 previous tax years</Check>
            <Check ok={zaTotal > 915}>More than 915 days in total over those 5 years ({zaTotal})</Check>
          </ul>
          <p className="text-xs text-muted">You'd need all three to become resident this way. Once resident, 330 days in a row outside South Africa ends it. Being "ordinarily resident" (South Africa being your real home) is a separate test this can't measure.</p>
          <YearInputs title="Earlier years" hint="Add South African days for years before your trips in the app, so the 5-year test is right."
            years={zaPrev.map((y) => ({ key: String(y.end), label: y.label, days: y.days, entered: y.entered }))} onSave={(next) => update({ ...r, za_years: next })} current={r.za_years} cols={5} />
        </div>

        {/* United States */}
        <div className="card space-y-3">
          <div className="flex items-start gap-2">
            <p className="text-sm font-semibold text-muted">United States · {year}</p>
            <span className="ml-auto"><VerdictPill v={usVerdict} /></span>
          </div>
          <p className="text-4xl font-extrabold">{us}<span className="text-base font-semibold text-muted"> days</span></p>
          <p className="text-xs text-muted">1 Jan to 31 Dec. Substantial presence test for US tax. Any part of a day counts, except passing through in under 24 hours. This is separate from the ESTA stay limit below.</p>
          <ul className="space-y-1.5 text-sm">
            <Check ok={us >= 31}>At least 31 days in the US this year ({us})</Check>
            <Check ok={usWeighted >= 183}>At least 183 days counting all of {year}, a third of {year - 1} and a sixth of {year - 2} ({Math.floor(usWeighted)})</Check>
          </ul>
          <p className="text-xs text-muted">{usMeets
            ? us < 183 ? 'You meet the test, but with fewer than 183 days this year you can usually still be treated as non-resident under the closer connection exception, by filing IRS Form 8840 to show your tax home is elsewhere.' : '183 days or more this year: you would be US tax resident, unless a tax treaty says otherwise.'
            : `You'd need ${Math.max(0, Math.ceil(183 - usWeighted))} more weighted days to meet the test.`}</p>
          <YearInputs title="US days in earlier years" hint="Add them if you were in the US before your trips in the app."
            years={usPrev} onSave={(next) => update({ ...r, us_years: next })} current={r.us_years} cols={2} />
        </div>
      </div>
    </div>
  )
}

function YearInputs({ title, hint, years, current, onSave, cols }: {
  title: string; hint: string; years: { key: string; label: string; days: number; entered: boolean }[]
  current: Record<string, number> | undefined; onSave: (next: Record<string, number>) => void; cols: number
}) {
  return (
    <div className="rounded-2xl bg-grey-tint p-3 text-xs">
      <p className="font-bold">{title}</p>
      <p className="mb-2 text-muted">{hint}</p>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {years.map((y) => (
          <label key={y.key} className="text-center">
            <span className="block text-[10px] font-semibold text-muted">{y.label}</span>
            <input className="w-full rounded-lg border border-line bg-white px-1 py-1 text-center text-sm tabular-nums" inputMode="numeric"
              defaultValue={y.entered ? y.days : ''} placeholder={String(y.days)}
              onBlur={(e) => {
                const v = e.target.value.trim()
                const next = { ...(current ?? {}) }
                if (v === '') delete next[y.key]; else next[y.key] = Math.max(0, Math.round(Number(v) || 0))
                if (JSON.stringify(next) !== JSON.stringify(current ?? {})) onSave(next)
              }} />
          </label>
        ))}
      </div>
    </div>
  )
}
