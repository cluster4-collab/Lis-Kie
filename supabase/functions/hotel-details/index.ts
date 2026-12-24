import { createClient } from 'npm:@supabase/supabase-js@2'

// Finds a booked hotel's public listing: photos, rating, amenities, website and its Booking.com page.
// Uses Google Hotels and Google Search through SerpApi (secret SERPAPI_KEY, shared with flights),
// at most two searches a booking. Members only.
// Actions: find (search again for one booking), pick (use another of the hotels already found, or none).

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

class Fail extends Error {}

async function serp(params: Record<string, string>): Promise<any> {
  const key = Deno.env.get('SERPAPI_KEY')?.trim()
  if (!key) throw new Fail('The hotel search is not connected.')
  const u = new URL('https://serpapi.com/search.json')
  for (const [k, v] of Object.entries({ hl: 'en', gl: 'uk', ...params, api_key: key })) u.searchParams.set(k, v)
  const r = await fetch(u, { signal: AbortSignal.timeout(45000) }).catch(() => { throw new Fail('The hotel search took too long. Try again in a minute.') })
  const j = await r.json().catch(() => null)
  if (r.status === 429) throw new Fail("This month's live searches are used up, or too many ran in the last hour.")
  if (j?.error && /returned any results|no results/i.test(j.error)) return {}
  if (!r.ok || !j || j.error) { console.error('serpapi', r.status, j?.error); throw new Fail('The hotel search failed. Try again in a minute.') }
  return j
}

const words = (s: string) => new Set(s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/([a-z])(\d)/g, '$1 $2').split(/[^\p{L}\p{N}]+/u).filter((w) => w && !['the', 'by', 'and', 'at', 'of'].includes(w)))
/** How alike two names are, from 0 to 1. */
function alike(a: string, b: string) {
  const x = words(a), y = words(b)
  if (!x.size || !y.size) return 0
  return (2 * [...x].filter((w) => y.has(w)).length) / (x.size + y.size)
}

function metres(aLat: number, aLng: number, bLat: number, bLng: number) {
  const r = Math.PI / 180
  const h = Math.sin(((bLat - aLat) * r) / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(((bLng - aLng) * r) / 2) ** 2
  return Math.round(12742000 * Math.asin(Math.sqrt(h)))
}

const web = (s: unknown) => typeof s === 'string' && /^https?:\/\//.test(s) ? s : null

function hotel(p: any, near: { lat: number; lng: number } | null) {
  const lat = p.gps_coordinates?.latitude ?? null, lng = p.gps_coordinates?.longitude ?? null
  return {
    token: p.property_token ?? p.name, name: String(p.name), address: p.address ?? null, phone: p.phone ?? null, lat, lng,
    away: near && lat != null && lng != null ? metres(near.lat, near.lng, lat, lng) : null,
    website: web(p.link)?.replace(/[?&]utm_[^#]*/, '') ?? null, description: p.description ?? null,
    stars: p.extracted_hotel_class ?? null, rating: p.overall_rating ?? null, reviews: p.reviews ?? null,
    amenities: (p.amenities ?? []).slice(0, 14), check_in: p.check_in_time ?? null, check_out: p.check_out_time ?? null,
    // Google serves any size asked for; the originals are far too big for a phone.
    images: Array.from(new Set((p.images ?? []).map((i: any) => web(i.original_image)?.replace(/=s10000$/, '=s1200')).filter((x: string | null) => x?.startsWith('https://')))).slice(0, 12) as string[],
  }
}

/** "Shibuya 1-2, Tokyo, 150-0002, Japan" -> "Tokyo, Japan" */
const townOf = (address: string) => address.split(',').map((x) => x.trim()).filter((x) => /^[\p{Script=Latin} .'-]+$/u.test(x)).slice(-2).join(', ')

async function bookingPage(name: string, town: string): Promise<string | null> {
  const j = await serp({ engine: 'google', q: `site:booking.com/hotel ${name} ${town}` })
  for (const r of j.organic_results ?? []) {
    const m = String(r.link).match(/^https:\/\/www\.booking\.com\/hotel\/([a-z]{2})\/([\w-]+)(?:\.[a-z]{2}(?:-[a-z]{2})?)?\.html/)
    if (!m) continue
    const title = String(r.title ?? '').split(/\s[|–]\s|,|\(/)[0]!
    if (alike(title, name) >= 0.8) return `https://www.booking.com/hotel/${m[1]}/${m[2]}.html`
  }
  return null
}

const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10)

async function find(b: any) {
  const doc = b.listing ?? {}
  const near = typeof doc.lat === 'number' && typeof doc.lng === 'number' ? { lat: doc.lat, lng: doc.lng } : null
  const town = townOf(b.directions ?? '') || b.trips?.place || ''
  // Prices don't matter here, so any bookable dates will do when the stay is too far off or past.
  const open = b.start_date > day(0) && b.end_date > b.start_date && b.end_date < day(300)
  const [found, link] = await Promise.all([
    serp({ engine: 'google_hotels', q: [b.title, town].filter(Boolean).join(', '), check_in_date: open ? b.start_date : day(30), check_out_date: open ? b.end_date : day(31), adults: '2', currency: 'GBP' }),
    b.kind === 'booking' && !b.link ? bookingPage(b.title, town).catch(() => null) : null,
  ])
  const list = (found.name ? [found] : found.properties ?? []).map((p: any) => hotel(p, near))
  const score = (h: any) => alike(h.name, b.title) - (h.away == null ? 0 : Math.min(h.away, 2000) / 1000)
  const options = list.sort((x: any, y: any) => score(y) - score(x)).slice(0, 5)
  const best = options[0]
  // With coordinates it has to be the right spot as well as a similar name. Without, nearly the same name.
  const sure = !!best && (best.away != null ? best.away < 250 && alike(best.name, b.title) >= 0.5 : alike(best.name, b.title) >= 0.8)
  return { link, listing: { status: sure ? 'matched' : options.length ? 'choose' : 'none', hotel: sure ? best : null, options, lat: near?.lat ?? null, lng: near?.lng ?? null, at: new Date().toISOString() } }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const secret = req.headers.get('x-cron-secret')
  if (secret) {
    // The database may call this too, with the same secret as the weekly flight job.
    const { data: ok } = await admin.rpc('check_flight_cron', { secret })
    if (!ok) return json({ error: 'Not allowed.' }, 403)
  } else {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    const { data: caller } = token ? await admin.auth.getUser(token) : { data: { user: null } }
    const email = caller.user?.email?.toLowerCase()
    if (!email) return json({ error: 'Sign in first.' }, 401)
    const { data: m } = await admin.from('members').select('email').ilike('email', email).maybeSingle()
    if (!m) return json({ error: 'Not a member.' }, 403)
  }

  const body = await req.json().catch(() => ({}))
  const { data: b } = await admin.from('bookings').select('*, trips(place)').eq('id', String(body.booking_id ?? '')).maybeSingle()
  if (!b) return json({ error: 'That booking is no longer here.' }, 404)

  try {
    let listing: any, link: string | null = null
    if (body.action === 'pick') {
      const options = b.listing?.options ?? []
      const chosen = body.token ? options.find((o: any) => o.token === body.token) : null
      if (body.token && !chosen) return json({ error: 'That hotel is no longer in the list. Search again.' }, 400)
      listing = { ...b.listing, status: chosen ? 'matched' : 'none', hotel: chosen }
    } else ({ listing, link } = await find(b))

    // Photos that came from the last match change with it. Ones the person added stay.
    const before: string[] = b.listing?.hotel?.images ?? []
    const own = (b.images ?? []).filter((x: string) => !before.includes(x))
    const images = own.length ? own : listing.hotel?.images ?? []
    const { error } = await admin.from('bookings').update({ listing, images, ...(link && !b.link ? { link } : {}) }).eq('id', b.id)
    if (error) throw new Error(error.message)
    return json({ status: listing.status })
  } catch (e) {
    if (e instanceof Fail) return json({ error: e.message }, 502)
    console.error(e)
    return json({ error: 'Something went wrong. Try again in a minute.' }, 500)
  }
})
