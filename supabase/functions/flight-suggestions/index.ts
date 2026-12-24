import { createClient } from 'npm:@supabase/supabase-js@2'

// Live flight options from Google Flights, read through SerpApi (secret SERPAPI_KEY).
// Actions: search (one trip, one date), offers (who sells a chosen flight), weekly (daily job
// that refreshes trips whose results are a week old). Members only, apart from the job.

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const HORIZON_DAYS = 330 // airlines put seats on sale about 11 months ahead
const WEEKLY_PER_RUN = 3
const KEEP_FOR_MANUAL = 60 // searches a month the weekly update never touches

class Fail extends Error {
  code: string
  constructor(message: string, code: string) { super(message); this.code = code }
}

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10)
const today = () => new Date().toISOString().slice(0, 10)

async function serp(params: Record<string, string>): Promise<any> {
  const key = Deno.env.get('SERPAPI_KEY')?.trim()
  if (!key) throw new Fail('Live fares are not connected yet. Add SERPAPI_KEY to the Supabase secrets.', 'no_key')
  const u = new URL('https://serpapi.com/search.json')
  for (const [k, v] of Object.entries({ hl: 'en', gl: 'uk', currency: 'GBP', ...params, api_key: key })) u.searchParams.set(k, v)
  let r: Response
  try { r = await fetch(u, { signal: AbortSignal.timeout(60000) }) } catch { throw new Fail('The flight search took too long. Try again in a minute.', 'timeout') }
  const j = await r.json().catch(() => null)
  if (r.status === 401) throw new Fail('SerpApi did not accept the key. Check SERPAPI_KEY in the Supabase secrets.', 'bad_key')
  if (r.status === 429) throw new Fail("This month's live searches are used up, or too many ran in the last hour.", 'quota')
  if (j?.error && /returned any results|no results/i.test(j.error)) return {}
  if (!r.ok || !j || j.error) { console.error('serpapi', r.status, j?.error); throw new Fail('The flight search failed. Try again in a minute.', 'upstream') }
  return j
}

async function searchesLeft(): Promise<number | null> {
  const key = Deno.env.get('SERPAPI_KEY')?.trim()
  if (!key) return null
  const j = await fetch(`https://serpapi.com/account.json?api_key=${encodeURIComponent(key)}`, { signal: AbortSignal.timeout(10000) }).then((r) => r.json()).catch(() => null)
  return typeof j?.total_searches_left === 'number' ? j.total_searches_left : null
}

const stops = (o: any) => o.legs.length - 1

function options(j: any, cabin: 'economy' | 'premium') {
  const all = [...(j.best_flights ?? []), ...(j.other_flights ?? [])]
    .filter((f: any) => typeof f.price === 'number' && f.flights?.length)
    .map((f: any) => ({
      id: `${cabin}:${f.flights.map((s: any) => `${s.flight_number} ${s.departure_airport?.time}`).join('|')}`,
      cabin, price: f.price, mins: f.total_duration, token: f.booking_token ?? null,
      legs: f.flights.map((s: any) => ({
        from: s.departure_airport?.id, fromName: s.departure_airport?.name, dep: s.departure_airport?.time,
        to: s.arrival_airport?.id, toName: s.arrival_airport?.name, arr: s.arrival_airport?.time,
        mins: s.duration, airline: s.airline, logo: s.airline_logo, flight: s.flight_number, plane: s.airplane ?? null,
        cabin: s.travel_class ?? null, legroom: parseInt(s.legroom ?? '', 10) || null, late: !!s.often_delayed_by_over_30_min,
      })),
      layovers: (f.layovers ?? []).map((l: any) => ({ mins: l.duration, code: l.id, name: l.name, overnight: !!l.overnight })),
    }))
  const seen = new Set<string>()
  const unique = all.filter((o: any) => !seen.has(o.id) && seen.add(o.id))
  // Every direct flight, plus connections from both ends: the cheapest and the shortest waits.
  const direct = unique.filter((o: any) => stops(o) === 0)
  const via = unique.filter((o: any) => stops(o) > 0)
  const wait = (o: any) => o.layovers.reduce((s: number, l: any) => s + l.mins, 0)
  const keep = new Set([...[...via].sort((a, b) => a.price - b.price).slice(0, 10), ...[...via].sort((a, b) => wait(a) - wait(b)).slice(0, 10)])
  return [...direct, ...keep]
}

async function search(trip_id: string, date: string) {
  const { data: plan } = await admin.from('flight_plans').select('*').eq('trip_id', trip_id).maybeSingle()
  if (!plan?.from_codes.length || !plan.to_codes.length) throw new Fail('Choose the airports first.', 'no_route')
  if (date < today()) throw new Fail('That date has passed.', 'past')
  const last = addDays(today(), HORIZON_DAYS)
  if (date > last) throw new Fail('Airlines have not put this date on sale yet.', 'too_early')
  const { data: s } = await admin.from('settings').select('flight_prefs').eq('id', 1).maybeSingle()
  const longHours = Number(s?.flight_prefs?.long_hours) || 6

  const route = { engine: 'google_flights', type: '2', departure_id: plan.from_codes.join(','), arrival_id: plan.to_codes.join(','), outbound_date: date, adults: String(plan.adults) }
  let eco = await serp({ ...route, travel_class: '1', stops: '2', show_hidden: 'true' })
  let found = options(eco, 'economy')
  if (!found.length) { eco = await serp({ ...route, travel_class: '1', stops: '3', show_hidden: 'true' }); found = options(eco, 'economy') }
  const hasDirect = found.some((o) => stops(o) === 0)
  const longHaul = found.length > 0 && Math.min(...found.map((o) => o.mins)) >= longHours * 60

  // The calendar takes one airport each side, so follow the cheapest flight we'd show (direct if there is one).
  const lead = found.filter((o) => !hasDirect || stops(o) === 0).sort((a, b) => a.price - b.price)[0]
  const pair = lead ? [lead.legs[0].from, lead.legs.at(-1).to] : [plan.from_codes[0], plan.to_codes[0]]

  // Nearby dates hang off the planned date, so browsing to another day doesn't search them again.
  const isMain = date === plan.depart_date
  const start = [addDays(date, -3), today()].sort().at(-1)!, end = [addDays(date, 3), last].sort()[0]
  const [prem, cal] = await Promise.all([
    longHaul ? serp({ ...route, travel_class: '2', stops: '2', show_hidden: 'true' }).catch((e) => ({ failed: e.message })) : null,
    isMain && found.length ? serp({ engine: 'google_flights_calendar', type: '2', departure_id: pair[0], arrival_id: pair[1], date_range_start: start, date_range_end: end, adults: String(plan.adults), travel_class: '1', stops: hasDirect ? '1' : '0' }).catch(() => null) : null,
  ])
  const premium = prem && !prem.failed ? options(prem, 'premium').filter((o) => o.legs.some((l: any) => /premium/i.test(l.cabin ?? ''))) : []

  const row = {
    trip_id, depart_date: date, from_codes: plan.from_codes, to_codes: plan.to_codes, adults: plan.adults, searched_at: new Date().toISOString(),
    results: {
      options: [...found, ...premium], long_haul: longHaul, premium_failed: !!prem?.failed,
      nearby: (cal?.prices ?? []).filter((p: any) => typeof p.price === 'number').map((p: any) => ({ date: p.outbound_date, price: p.price })),
      nearby_route: pair, nearby_direct: hasDirect,
      level: eco.price_insights?.price_level ?? null, typical: eco.price_insights?.typical_price_range ?? null,
      google_url: eco.search_metadata?.google_flights_url ?? null, searches_left: await searchesLeft(),
    },
  }
  const { data, error } = await admin.from('flight_searches').upsert(row).select().single()
  if (error) throw new Error(error.message)
  return data
}

async function offers(trip_id: string, date: string, token: string) {
  const { data: row } = await admin.from('flight_searches').select('*').eq('trip_id', trip_id).eq('depart_date', date).maybeSingle()
  const option = row?.results.options.find((o: any) => o.token === token)
  if (!option) throw new Fail('That flight is from an older search. Refresh and pick it again.', 'stale')
  const j = await serp({ engine: 'google_flights', type: '2', departure_id: row.from_codes.join(','), arrival_id: row.to_codes.join(','), outbound_date: date, adults: String(row.adults), travel_class: option.cabin === 'premium' ? '2' : '1', booking_token: token })
  const list = (j.booking_options ?? []).map((b: any) => b.together).filter(Boolean).map((t: any) => ({
    seller: t.book_with ?? 'Seller', airline: !!t.airline, price: t.price ?? null, fare: t.option_title ?? null,
    extras: [...(t.extensions ?? []), ...(t.baggage_prices ?? [])],
    url: t.booking_request?.url ?? null, post: t.booking_request?.post_data ?? null, phone: t.booking_phone ?? null,
  }))
  list.sort((a: any, b: any) => Number(b.airline) - Number(a.airline) || (a.price ?? 1e9) - (b.price ?? 1e9))
  return { offers: list, google_url: j.search_metadata?.google_flights_url ?? row.results.google_url }
}

async function weekly() {
  const { data: s } = await admin.from('settings').select('flight_prefs').eq('id', 1).maybeSingle()
  if (s?.flight_prefs?.weekly === false) return { skipped: 'off' }
  const left = await searchesLeft()
  if (left == null || left < KEEP_FOR_MANUAL) return { skipped: 'quota', left }
  const [plans, booked, done] = await Promise.all([
    admin.from('flight_plans').select('*').eq('auto', true).gt('depart_date', today()).lte('depart_date', addDays(today(), HORIZON_DAYS)),
    admin.from('bookings').select('trip_id').eq('kind', 'flight').in('status', ['booked', 'paid']),
    admin.from('flight_searches').select('trip_id, depart_date, searched_at'),
  ])
  const err = plans.error ?? booked.error ?? done.error
  if (err) throw new Error(err.message)
  const has = new Set(booked.data!.map((b) => b.trip_id))
  const at = new Map(done.data!.map((d) => [`${d.trip_id} ${d.depart_date}`, d.searched_at]))
  const weekAgo = new Date(Date.now() - 6.5 * 86400000).toISOString()
  const due = plans.data!.filter((p) => p.from_codes.length && p.to_codes.length && !has.has(p.trip_id))
    .map((p) => ({ p, last: at.get(`${p.trip_id} ${p.depart_date}`) ?? '' }))
    .filter((x) => x.last < weekAgo).sort((a, b) => a.last.localeCompare(b.last) || a.p.depart_date.localeCompare(b.p.depart_date))
    .slice(0, WEEKLY_PER_RUN)
  const out = await Promise.all(due.map(({ p }) => search(p.trip_id, p.depart_date).then(() => 'ok', (e) => { console.error('weekly', p.trip_id, e.message); return e.message })))
  await admin.from('flight_searches').delete().lt('depart_date', today())
  return { refreshed: out }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const body = await req.json().catch(() => ({}))
  try {
    // Either the database's own job, which holds the vault secret, or a signed-in member.
    const secret = req.headers.get('x-cron-secret')
    if (secret || body.action === 'weekly') {
      const { data: ok } = await admin.rpc('check_flight_cron', { secret: secret ?? '' })
      if (!ok) return json({ error: 'Not allowed.' }, 403)
      if (body.action === 'weekly') return json(await weekly())
    } else {
      const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
      const { data: caller } = token ? await admin.auth.getUser(token) : { data: { user: null } }
      const email = caller.user?.email?.toLowerCase()
      if (!email) return json({ error: 'Sign in first.' }, 401)
      const { data: members } = await admin.from('members').select('email')
      if (!members?.some((m) => m.email.toLowerCase() === email)) return json({ error: 'Not a member.' }, 403)
    }

    const trip = String(body.trip_id ?? ''), date = String(body.date ?? '')
    if (!/^[0-9a-f-]{36}$/i.test(trip) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return json({ error: 'Missing trip or date.' }, 400)
    if (body.action === 'offers') return json(await offers(trip, date, String(body.token ?? '')))
    return json(await search(trip, date))
  } catch (e) {
    if (e instanceof Fail) return json({ error: e.message, code: e.code }, 422)
    console.error(e)
    return json({ error: 'Something went wrong with the flight search.' }, 500)
  }
})
