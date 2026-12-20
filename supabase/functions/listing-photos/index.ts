import { createClient } from 'npm:@supabase/supabase-js@2'

// Photos for a stay. Members only.
// 1. Reads the listing page (Airbnb, Booking.com, a hotel site) for its gallery and og:image.
// 2. If that gives fewer than 3 photos (Booking.com often blocks robots), searches the web's
//    image results for the property name and place (Bing, then DuckDuckGo).
// 3. Last resort: Unsplash photos of the place, marked as "similar".
// Returns { images, title, source: 'listing' | 'search' | 'similar' | 'none', query }.

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const BROWSER = {
  'User-Agent': UA,
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'en-GB,en;q=0.9',
  'Sec-Fetch-Dest': 'document', 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Site': 'none', 'Upgrade-Insecure-Requests': '1',
}

async function getText(url: string, headers: Record<string, string> = BROWSER, ms = 9000): Promise<string | null> {
  try {
    const r = await fetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(ms) })
    if (!r.ok) return null
    return (await r.text()).slice(0, 4_000_000)
  } catch { return null }
}

const decode = (s: string) => s.replace(/\\u002F/g, '/').replace(/\\\//g, '/').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")

function fromListing(html: string): { images: string[]; title: string | null } {
  const found: string[] = []
  const add = (u: string) => {
    const clean = decode(u)
    if (!/^https:\/\//.test(clean)) return
    const key = clean.split('?')[0]!.replace(/\/(max|square)\d+(x\d+)?\//, '/')
    if (!found.some((f) => f.split('?')[0]!.replace(/\/(max|square)\d+(x\d+)?\//, '/') === key)) found.push(clean)
  }
  for (const m of html.matchAll(/<meta[^>]+property=["']og:image(?::url)?["'][^>]+content=["']([^"']+)["']/gi)) add(m[1]!)
  for (const m of html.matchAll(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/gi)) add(m[1]!)
  // Airbnb gallery
  for (const m of html.matchAll(/https:\/\/a0\.muscache\.com\/im\/pictures\/[A-Za-z0-9_\-\/\.]+?\.(?:jpe?g|webp|png)/g)) add(m[0] + '?im_w=1200')
  // Booking.com gallery, any size, upgraded to a large one
  for (const m of html.matchAll(/https:(?:\\?\/){2}cf\.bstatic\.com(?:\\?\/)xdata(?:\\?\/)images(?:\\?\/)hotel(?:\\?\/)[a-z0-9_]+(?:\\?\/)(\d+)\.(?:jpg|webp)(?:\?k=[a-f0-9]+)?/g)) {
    const u = decode(m[0]).replace(/\/hotel\/[a-z0-9_]+\//, '/hotel/max1280x900/')
    add(u)
  }
  const title = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1]
    ?? html.match(/"name"\s*:\s*"([^"]{3,120})"/)?.[1]
    ?? html.match(/<title>([^<]{3,160})<\/title>/i)?.[1]
    ?? null
  return { images: found, title: title ? decode(title).replace(/\s*[|–-]\s*(Booking\.com|Airbnb).*$/i, '').replace(/,?\s*Updated \d{4} Prices.*$/i, '').trim() : null }
}

const looksLikePhoto = (u: string) => /^https:\/\//.test(u) && !/logo|icon|sprite|avatar|\.svg|\.gif/i.test(u)

async function bingImages(q: string): Promise<string[]> {
  const html = await getText(`https://www.bing.com/images/search?q=${encodeURIComponent(q)}&qft=+filterui:imagesize-large&form=IRFLTR&first=1`)
  if (!html) return []
  const out: string[] = []
  for (const m of html.matchAll(/murl&quot;:&quot;(.*?)&quot;/g)) { const u = decode(m[1]!); if (looksLikePhoto(u) && !out.includes(u)) out.push(u) }
  for (const m of html.matchAll(/"murl":"(.*?)"/g)) { const u = decode(m[1]!); if (looksLikePhoto(u) && !out.includes(u)) out.push(u) }
  return out
}

async function ddgImages(q: string): Promise<string[]> {
  const page = await getText(`https://duckduckgo.com/?q=${encodeURIComponent(q)}&iax=images&ia=images`)
  const vqd = page?.match(/vqd=["']?([\d-]+)/)?.[1]
  if (!vqd) return []
  const res = await getText(`https://duckduckgo.com/i.js?l=uk-en&o=json&q=${encodeURIComponent(q)}&vqd=${vqd}&f=,,,,,&p=1`, { 'User-Agent': UA, Accept: 'application/json', Referer: 'https://duckduckgo.com/' })
  try {
    const j = JSON.parse(res ?? '')
    return (j.results ?? []).map((r: { image?: string }) => r.image ?? '').filter(looksLikePhoto)
  } catch { return [] }
}

async function unsplash(q: string): Promise<string[]> {
  const key = Deno.env.get('UNSPLASH_ACCESS_KEY')
  if (!key || !q) return []
  const u = new URL('https://api.unsplash.com/search/photos')
  u.searchParams.set('query', q); u.searchParams.set('orientation', 'landscape'); u.searchParams.set('per_page', '6'); u.searchParams.set('content_filter', 'high')
  try {
    const r = await fetch(u, { headers: { Authorization: `Client-ID ${key}`, 'Accept-Version': 'v1' }, signal: AbortSignal.timeout(8000) })
    if (!r.ok) return []
    const j = await r.json()
    return (j.results ?? []).map((p: { urls: { regular: string } }) => p.urls.regular)
  } catch { return [] }
}

// A readable name from a listing link, e.g. booking.com/hotel/jp/apa-hotel-roppongi.html -> "apa hotel roppongi"
function nameFromLink(url: URL | null): string {
  if (!url) return ''
  const seg = url.pathname.split('/').filter(Boolean).pop() ?? ''
  const s = seg.replace(/\.[a-z-]+\.html$|\.html$/i, '').replace(/[-_]+/g, ' ').trim()
  return /^\d+$/.test(s) ? '' : s
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const { data: caller } = token ? await admin.auth.getUser(token) : { data: { user: null } }
  const email = caller.user?.email?.toLowerCase()
  if (!email) return json({ error: 'Sign in first.' }, 401)
  const { data: m } = await admin.from('members').select('email').ilike('email', email).maybeSingle()
  if (!m) return json({ error: 'Not a member.' }, 403)

  const body = await req.json().catch(() => ({}))
  let url: URL | null = null
  if (body.url) {
    try { url = new URL(String(body.url)) } catch { return json({ error: 'That link does not look right.' }, 400) }
    if (!/^https?:$/.test(url.protocol)) return json({ error: 'Only web links work.' }, 400)
  }
  const name = String(body.name ?? '').trim().slice(0, 120)
  const place = String(body.place ?? '').trim().slice(0, 80)

  // 1. The listing page itself
  let images: string[] = []
  let title: string | null = null
  if (url) {
    const tries = [url.toString()]
    if (/booking\.com$/i.test(url.hostname) && !/\.en-gb\.html$/.test(url.pathname)) tries.push(url.toString().replace(/\.html(\?|$)/, '.en-gb.html$1'))
    for (const t of tries) {
      const html = await getText(t)
      if (!html) continue
      const got = fromListing(html)
      title ??= got.title
      images = Array.from(new Set([...images, ...got.images]))
      if (images.length >= 3) break
    }
  }
  if (images.length >= 3) return json({ images: images.slice(0, 12), title, source: 'listing' })

  // 2. Search for the property by name
  const who = name || title || nameFromLink(url)
  const query = [who, place && !who.toLowerCase().includes(place.toLowerCase()) ? place : ''].filter(Boolean).join(' ').trim()
  if (query) {
    let found = await bingImages(query)
    if (found.length < 3) found = [...found, ...(await ddgImages(query))]
    const all = Array.from(new Set([...images, ...found])).slice(0, 12)
    if (all.length) return json({ images: all, title, source: images.length && !found.length ? 'listing' : 'search', query })
  }

  // 3. Something nice from the place, clearly marked as similar
  const similar = await unsplash(place ? `${place} hotel room` : query)
  if (images.length || similar.length) return json({ images: [...images, ...similar].slice(0, 8), title, source: similar.length ? 'similar' : 'listing', query })
  return json({ images: [], title, source: 'none', query })
})
