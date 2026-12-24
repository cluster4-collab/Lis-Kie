// Reads a stay out of an Airbnb or Booking.com confirmation: pasted text, an email or a PDF.
// Everything here is a best reading that the person checks before saving.
import type { BookingStatus } from './types'

export interface Money { amount: number; currency: string }

export interface ParsedBooking {
  provider: 'airbnb' | 'booking' | null
  cancelled: boolean
  title: string | null
  reference: string | null
  start_date: string | null
  start_time: string | null
  end_date: string | null
  end_time: string | null
  total: Money | null
  /** Whether the confirmation says what is paid or still due. */
  payment_known: boolean
  status: BookingStatus
  due_date: string | null
  due: Money | null
  link: string | null
  details: string | null
  directions: string | null
  access_info: string | null
  notes: string | null
  /** Where the property is, when the confirmation gives coordinates. */
  at: { lat: number; lng: number } | null
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
// Capitalised or upper case only, so "you may 2 days before" isn't read as a date.
const MONTH = `(${MONTH_NAMES.flatMap((m) => [m, m.toUpperCase(), m.slice(0, 3), m.slice(0, 3).toUpperCase()]).concat('Sept').sort((a, b) => b.length - a.length).join('|')})\\b\\.?`
const DAY = '(\\d{1,2})(?:st|nd|rd|th)?\\b'
const YEAR = '(?:,?\\s+(20\\d\\d)\\b)?'
const DATE = new RegExp(
  `(?<![\\d:.,/])${DAY}\\s+(?:of\\s+)?${MONTH}${YEAR}|\\b${MONTH}\\s+${DAY}(?![:.]\\d|\\s*[ap]\\.?m)${YEAR}|\\b(20\\d\\d)-(\\d\\d)-(\\d\\d)|(?<![\\d/])(\\d{1,2})/(\\d{1,2})/(20\\d\\d)\\b`, 'g')

interface FoundDate { index: number; end: number; day: number; month: number; year: number | null }

function findDates(text: string): FoundDate[] {
  return [...text.matchAll(DATE)].map((m) => {
    const at = { index: m.index, end: m.index + m[0].length }
    const mon = (s: string) => MONTHS.indexOf(s.slice(0, 3).toLowerCase()) + 1
    if (m[2]) return { ...at, day: +m[1]!, month: mon(m[2]), year: m[3] ? +m[3] : null }
    if (m[4]) return { ...at, day: +m[5]!, month: mon(m[4]), year: m[6] ? +m[6] : null }
    if (m[7]) return { ...at, day: +m[9]!, month: +m[8]!, year: +m[7] }
    // 04/28/2027 can only be American; anything else is read day first.
    const us = +m[11]! > 12
    return { ...at, day: us ? +m[11]! : +m[10]!, month: us ? +m[10]! : +m[11]!, year: +m[12]! }
  }).filter((d) => d.month >= 1 && d.month <= 12 && d.day >= 1 && d.day <= new Date(d.year ?? 2028, d.month, 0).getDate())
}

const isoOf = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`

/** Airbnb often leaves the year out: use the first time that date comes round on or after `from`. */
function resolve(d: FoundDate, from: string): string {
  if (d.year) return isoOf(d.year, d.month, d.day)
  let y = +from.slice(0, 4)
  while (isoOf(y, d.month, d.day) < from || d.day > new Date(y, d.month, 0).getDate()) y++
  return isoOf(y, d.month, d.day)
}

function findTimes(text: string): string[] {
  return [...text.matchAll(/(?<![\d:.,])(\d{1,2})[:.](\d{2})(?![\d.])\s*([ap])?\.?m?\b|(?<![\d:.,])(\d{1,2})\s*([ap])\.?m\b/gi)].flatMap((m) => {
    let h = +(m[1] ?? m[4])!
    const min = m[2] ?? '00', half = (m[3] ?? m[5])?.toLowerCase()
    if (half === 'p' && h < 12) h += 12
    if (half === 'a' && h === 12) h = 0
    return h < 24 && +min < 60 ? [`${String(h).padStart(2, '0')}:${min}`] : []
  })
}

const CHECK_IN = /\b(?:check[\s-]?in|arrival)\b/gi
const CHECK_OUT = /\b(?:check[\s-]?out|departure)\b/gi

interface Stay { start: FoundDate; end: FoundDate | null; startTime: string | null; endTime: string | null }

function findStay(text: string): Stay | null {
  const ins = [...text.matchAll(CHECK_IN)].map((m) => m.index)
  const outs = [...text.matchAll(CHECK_OUT)].map((m) => m.index)
  const dates = findDates(text)
  const within = (from: number, to: number) => dates.filter((d) => d.index >= from && d.index < to)
  const partial: Stay[] = []

  for (const i of ins) {
    const o = outs.find((x) => x > i)
    if (o != null && o - i < 400) {
      const between = within(i, o)
      const nextIn = ins.find((x) => x > o) ?? Infinity
      if (between.length && between[0]!.index - i < 100) {
        // "Check-in <date>" then "Check-out <date>"
        const end = within(o, Math.min(o + 100, nextIn))[0]
        if (end) {
          return {
            start: between[0]!, end,
            startTime: findTimes(text.slice(i, o))[0] ?? null,
            endTime: findTimes(text.slice(o, Math.min(end.end + 45, nextIn)).split('\n').slice(0, 5).join('\n')).at(-1) ?? null,
          }
        }
      } else if (o - i < 30) {
        // Two columns: both labels, then both dates, then both times
        const after = within(o, o + 140)
        if (after.length >= 2) {
          const times = findTimes(text.slice(after[1]!.end, after[1]!.end + 80))
          const inline = findTimes(text.slice(after[0]!.end, after[1]!.index))
          const all = [...inline, ...times]
          return { start: after[0]!, end: after[1]!, startTime: all[0] ?? null, endTime: all.length > 1 ? all.at(-1)! : null }
        }
        // Booking.com's PDF: big day numbers on one line, the months under them
        const m = text.slice(o, o + 160).match(new RegExp(`\\n\\s*(\\d{1,2})\\s+(\\d{1,2})\\b[^\\n]*\\n\\s*${MONTH}\\s+(?:(20\\d\\d)\\s+)?${MONTH}(?:\\s+(20\\d\\d))?`))
        if (m) {
          const mk = (day: string, mon: string, year?: string): FoundDate => ({ index: o, end: o, day: +day, month: MONTHS.indexOf(mon.slice(0, 3).toLowerCase()) + 1, year: year ? +year : null })
          const times = findTimes(text.slice(o + m.index! + m[0].length, o + m.index! + m[0].length + 110))
          return { start: mk(m[1]!, m[3]!, m[4]), end: mk(m[2]!, m[5]!, m[6]), startTime: times[0] ?? null, endTime: times.length > 1 ? times.at(-1)! : null }
        }
      }
    }
    const only = within(i, i + 60)[0]
    if (only) partial.push({ start: only, end: null, startTime: findTimes(text.slice(only.end, only.end + 40))[0] ?? null, endTime: null })
  }

  // "1 Apr – 28 Jun 2027", "Apr 1 – 28, 2027", "1 – 28 April 2027"
  for (let n = 1; n < dates.length; n++) {
    const a = dates[n - 1]!, b = dates[n]!
    if (/^\s*(?:[-–—]|to|until)\s*(?:[A-Z][a-z]{2,8},?\s*)?$/.test(text.slice(a.end, b.index))) return { start: { ...a, year: a.year ?? (b.year && (a.month > b.month ? b.year - 1 : b.year)) }, end: b, startTime: null, endTime: null }
  }
  for (const d of dates) {
    const after = text.slice(d.end).match(/^\s*[-–—]\s*(\d{1,2})\b(?!:)(?:,?\s+(20\d\d))?/)
    if (after && +after[1]! > d.day) { const year = d.year ?? (after[2] ? +after[2] : null); return { start: { ...d, year }, end: { ...d, day: +after[1]!, year }, startTime: null, endTime: null } }
    const before = text.slice(0, d.index).match(/\b(\d{1,2})\s*[-–—]\s*$/)
    if (before && +before[1]! >= 1 && +before[1]! < d.day) return { start: { ...d, day: +before[1]! }, end: d, startTime: null, endTime: null }
  }
  return partial[0] ?? null
}

const SYMBOLS: Record<string, string> = { '£': 'GBP', '€': 'EUR', '$': 'USD', 'US$': 'USD', 'A$': 'AUD', 'AU$': 'AUD', 'C$': 'CAD', 'CA$': 'CAD', 'NZ$': 'NZD', 'S$': 'SGD', 'SG$': 'SGD', 'MX$': 'MXN', '¥': 'JPY', 'JP¥': 'JPY', '￥': 'JPY', R: 'ZAR', '฿': 'THB', '₹': 'INR', '₺': 'TRY', 'zł': 'PLN', 'Kč': 'CZK' }
const CODES = 'GBP|EUR|USD|ZAR|JPY|CHF|AUD|CAD|NZD|SEK|NOK|DKK|CZK|PLN|HUF|TRY|MAD|AED|THB|INR|MXN|SGD'
const SYMBOL = '(?:US|AU?|CA?|NZ|SG?|MX)?\\$|(?:JP)?¥|[£€￥฿₹₺]|zł|Kč'
const NUMBER = "(\\d{1,3}(?:[ ,.'’]\\d{3})+(?:[.,]\\d{1,2})?(?!\\d)|\\d+(?:[.,]\\d{1,2})?(?!\\d))"
const MONEY = new RegExp(`(?:(?<![A-Za-z])(${CODES}|R(?=[ \\d])|${SYMBOL})\\s?${NUMBER}(?:\\s?(${CODES})\\b)?|(?<![\\d.,])${NUMBER}\\s?(${CODES}|${SYMBOL})(?![A-Za-z\\d]))`, 'g')

function toNumber(s: string) {
  const plain = s.replace(/[\s'’]/g, '')
  const last = Math.max(plain.lastIndexOf('.'), plain.lastIndexOf(','))
  if (last < 0) return +plain
  const decimals = plain.length - last - 1
  const digits = plain.replace(/[.,]/g, '')
  return decimals === 3 ? +digits : +digits / 10 ** decimals
}

interface FoundMoney extends Money { index: number }

function findMoney(text: string, fallback?: string): FoundMoney[] {
  return [...text.matchAll(MONEY)].map((m) => {
    const sym = m[3] ?? m[1] ?? m[5]!
    const currency = SYMBOLS[sym] ?? sym
    // "Total (AUD)  $1,200" means Australian dollars
    return { index: m.index, amount: toNumber(m[2] ?? m[4]!), currency: sym === '$' && fallback ? fallback : currency }
  }).filter((x) => x.amount > 0)
}

/** The first amount shortly after a label, on its line or one of the next two. */
function moneyAfter(text: string, label: RegExp): Money | null {
  for (const m of text.matchAll(new RegExp(`^\\W*(?:${label.source})`, 'gim'))) {
    const rest = text.slice(m.index + m[0].length).split('\n').slice(0, 3).join('\n').slice(0, 90)
    const code = rest.match(new RegExp(`^[^\\n]{0,12}\\((${CODES})\\)`))?.[1]
    const hit = findMoney(rest, code)[0]
    // "Total price of the reservation. If you cancel… £50" is a sentence, not a price line.
    if (hit && !/[.!?;]\s|(?:\w+\W+){6}/.test(rest.slice(0, hit.index).replace(/^\s*\([^)]*\)/, ''))) return { amount: hit.amount, currency: hit.currency }
  }
  return null
}

const line = (s: string | undefined | null) => s?.replace(/\s+/g, ' ').trim() || null

function findTitle(text: string, provider: ParsedBooking['provider']): string | null {
  const lines = text.split('\n')
  const usable = (s: string | null) => s && s.length > 2 && s.length < 120 && !/https?:|^\W*$|^\W*\d{1,2}[:.]\d\d\b|\b(?:from|until) \d|booking\.com|\bgenius\b|\bconfirmed\b|^(?:thanks|great|your|trip|view|show|get|see|manage|check[\s-]?in|check[\s-]?out|image|photo|address|message)\b/i.test(s) ? s : null
  const above = (test: RegExp) => {
    const at = lines.findIndex((l) => test.test(l))
    for (let i = at - 1; at > 0 && i >= Math.max(0, at - 3); i--) { const t = usable(line(lines[i])); if (t) return t }
    return null
  }
  if (provider === 'airbnb') {
    const kind = above(/^\s*(?:entire|private room|shared room|room in|home hosted)\b/i) ?? above(/\bhosted by\b/i)
    if (kind) return kind
    const place = text.match(/(?:reservation|booking|trip)(?: is)? confirmed (?:for|in) ([^\n!.]{2,60})/i)?.[1] ?? text.match(/you['’]re going to ([^\n!.]{2,60})/i)?.[1]
    return place ? `Airbnb in ${line(place)}` : null
  }
  const named = text.match(/(?:booking|reservation|stay) (?:at|with) ([^\n!]{3,90}?)(?: (?:is|has been|was) (?:now )?(?:confirmed|cancell?ed|booked)|[!.]?\n)/i)?.[1]
    ?? text.match(/\n\s*([^\n]{3,90}?) is expecting you/i)?.[1]
  const at = (re: RegExp) => { const i = text.search(re); return i < 0 ? Infinity : i }
  const labels = [/^\s*address\b/i, /^\s*check[\s-]?in\b/i]
  // The name sits above whichever comes first.
  if (at(/^address\b/im) > at(/^check[\s-]?in\b/im)) labels.reverse()
  return usable(line(named)) ?? above(labels[0]!) ?? above(labels[1]!)
}

/** In a PDF the name is everything above "Address" in its block, often over several lines. */
function titleAbove(blocks: string[]): string | null {
  for (const b of blocks) {
    const above = b.split(/^address\b/im)
    if (above.length < 2) continue
    // Leave out the name repeated in the local script, as in "Hotel (ホテル)".
    const name = line(above[0]!.replace(/\([^)]*[^\u0000-\u024f\u2000-\u206f][^)]*\)/g, ''))
    if (name && name.length > 2 && name.length < 120) return name
  }
  return null
}

function findAddress(text: string): string | null {
  const m = text.match(/(?:^|\n)\s*(?:address|location)\s*:?[ \t]*\n?((?:[^\n]+\n?){1,3})/i)
  if (!m) return null
  const out: string[] = []
  for (const l of m[1]!.split('\n').map((x) => x.trim())) {
    if (!l || /^(phone|get directions|show directions|directions|email|gps|check|view|map|house|print|contact|property|reservation|booking|who['’]?s|guests?\b|confirmation|cancellation|getting|payment|message|house|wi-?fi|\+?\d[\d\s()-]{7,}$)/i.test(l)) break
    out.push(l)
  }
  // Keep the readable address when the local script is repeated after it.
  const latin = out.join(', ').split(/,\s*/).filter((x) => !/[^\u0000-\u024f\u2000-\u206f]/.test(x))
  const s = (latin.length > 1 ? latin : out).join(', ').replace(/,\s*,/g, ',').replace(/\s*[-–]?\s*(?:show|get) (?:directions|map).*$/i, '')
  return s.length > 5 ? s : null
}

export interface PageLink { href: string; text: string }

function findLink(text: string, links: PageLink[]): { link: string; label: string | null } | null {
  const all = [...links, ...[...text.matchAll(/https?:\/\/[^\s<>")\]]+/g)].map((m) => ({ href: m[0], text: '' }))]
  let best = null as { link: string; label: string | null } | null
  for (const l of all) {
    const decoded = (() => { try { return decodeURIComponent(l.href) } catch { return l.href } })()
    const room = decoded.match(/airbnb\.[a-z.]+\/rooms\/((?:plus\/|luxury\/)?\d+)/)
    const hotel = decoded.match(/booking\.com\/hotel\/([a-z]{2}\/[\w.-]+?\.html)/)
    const link = room ? `https://www.airbnb.co.uk/rooms/${room[1]}` : hotel ? `https://www.booking.com/hotel/${hotel[1]!.replace(/\.[a-z]{2}(?:-[a-z]{2})?\.html$/, '.html')}` : null
    if (!link || (best && best.link !== link)) continue
    const label = line(l.text)
    best = { link, label: best?.label ?? (label && label.length > 3 && !/^(view|show|see|get|open|manage|listing|https?:)/i.test(label) ? label : null) }
  }
  return best
}

export const cleanText = (s: string) => s.replace(/\r\n?/g, '\n').replace(/[\u00a0\u202f\u2007\u2009]/g, ' ').replace(/[\u200b-\u200f\u2060\ufeff\u00ad\u034f]/g, '')
  .split('\n').map((l) => l.replace(/^\s*>+ ?/, '').replace(/[ \t]+/g, ' ').trim()).filter(Boolean).join('\n')

export function parseBooking(raw: string, today: string, links: PageLink[] = [], blocks: string[] = []): ParsedBooking {
  const text = cleanText(raw)
  const count = (re: RegExp) => (text.match(re) ?? []).length
  const hrefs = links.map((l) => l.href).join(' ')
  const airbnb = count(/airbnb/gi) + count(/\bHM[A-Z0-9]{8}\b/g) * 5 + (/airbnb\.[a-z.]+\/rooms/.test(hrefs) ? 3 : 0)
  const booking = count(/booking\.com/gi) + (/booking\.com\/hotel/.test(hrefs) ? 3 : 0)
  // Screenshots rarely show the site's name, so fall back on the words each one uses.
  const sounds = /\bconfirmation code\b|\bhosted by\b|\bcheckout\b|who['’]s coming|message host/i.test(text) ? 'airbnb'
    : /\bPIN\b|\bgenius\b|(?:confirmation|booking) number|contact property/i.test(text) ? 'booking' : null
  const provider = airbnb > booking ? 'airbnb' : booking > 0 ? 'booking' : sounds

  const cancelled = /\b(?:reservation|booking|trip|stay)\b[^\n.]{0,60}\b(?:is|was|has been|been|successfully) cancell?ed\b|^(?:subject: *)?(?:fwd?: *)?(?:cancell?ed|cancellation confirmed)\b/im.test(text)

  // Dates
  const apart = blocks.join('\n')
  const stay = findStay(apart) ?? findStay(text)
  const start_date = stay ? resolve(stay.start, today) : null
  let end_date = stay?.end && start_date ? resolve(stay.end, start_date) : null
  const start_time = stay?.startTime ?? null, end_time = stay?.endTime ?? null
  if (start_date && end_date && end_date <= start_date) end_date = null

  // Reference
  const labelled = text.match(/(?:confirmation|booking|reservation)\s*(?:number|code|no\.?|reference|id)\s*[:#]?\s*([A-Z0-9][A-Z0-9.\- ]{4,18})/i)?.[1]
  const digits = labelled?.match(/^[\d.\- ]+/)?.[0].replace(/\D/g, '')
  const reference = text.match(/\bHM[A-Z0-9]{8}\b/)?.[0] ?? (digits && digits.length >= 8 ? digits : null)
    // An Airbnb code is always HM and eight more, so anything else was misread: better blank than wrong.
    ?? (provider === 'airbnb' ? null : labelled?.match(/^(?=[A-Z0-9]*\d)[A-Z0-9]{5,}/)?.[0]) ?? null
  const pin = text.match(/\bPIN(?: code)?\s*:?\s*(\d{4})\b/i)?.[1]

  // Money
  const total = moneyAfter(text, /\b(?:total (?:price|cost|amount|to pay)|grand total|price total)\b/)
    ?? moneyAfter(text, /(?<!sub[- ]?)\btotal\b(?! nights?| guests?| paid)/)
    ?? moneyAfter(text, /\b(?:amount paid|total paid|you paid)\b/) ?? moneyAfter(text, /\b(?:you['’]ll pay|final price|price)\b/)
  const paid = moneyAfter(text, /\b(?:amount paid|total paid|you(?:['’]ve)? paid|paid today|paid so far)\b/)
  const near = (a: Money | null, b: Money | null) => !!a && !!b && a.currency === b.currency && Math.abs(a.amount - b.amount) < 1

  let due: Money | null = null, due_date: string | null = null
  const later = [...text.matchAll(/\b(?:remaining|balance|next payment|scheduled payment|payment \d of|due(?: on| by)?|will be charged|will charge|rest of)\b/gi)]
  for (const m of later) {
    const around = text.slice(Math.max(0, m.index - 60), m.index + 130)
    const d = findDates(text.slice(m.index, m.index + 130))[0]
    const cash = findMoney(text.slice(m.index, m.index + 130), total?.currency)[0] ?? findMoney(around, total?.currency)[0]
    if (!d || (!cash && !total)) continue
    due_date = resolve(d, today)
    due = cash && (!total || (cash.currency === total.currency && cash.amount <= total.amount)) ? { amount: cash.amount, currency: cash.currency } : total
    break
  }
  if (total && paid && !near(total, paid) && paid.currency === total.currency && paid.amount < total.amount) due = { amount: Math.round((total.amount - paid.amount) * 100) / 100, currency: total.currency }
  const atProperty = /\bpay(?:ment)?\b[^.\n]{0,60}\b(?:at the property|during your stay|when you (?:arrive|stay))|no prepayment|property will (?:handle|take) (?:the )?payment/i.test(text)
  const settled = !due && (near(total, paid) || /\bpaid in full\b|\bpayment (?:is )?(?:complete|received|successful)|\bpaid online\b|you(?:['’]ve| have) (?:already )?paid/i.test(text))
  const status: BookingStatus = settled ? 'paid' : 'booked'
  if (!settled && !due_date && atProperty) due_date = start_date

  // Everything else
  const found = findLink(text, links)
  const title = titleAbove(blocks) ?? (provider === 'booking' ? found?.label ?? null : null) ?? findTitle(text, provider) ?? found?.label ?? null
  const address = findAddress(apart) ?? findAddress(text)
  const gps = text.match(/([NS])\s*0*(\d{1,2})°\s*(\d[\d.]*)['’]?,?\s*([EW])\s*0*(\d{1,3})°\s*(\d[\d.]*)/)
  const phoneIn = (t: string) => t.match(/\b(?:phone|telephone|tel)\b[^\n+\d]{0,12}\n?(\+?\d[\d ()-]{7,17}\d)/i)?.[1]
  const phone = phoneIn(apart) ?? phoneIn(text) ?? null
  const host = text.match(/\bhosted by ([^\n,.·|]{2,40})/i)?.[1]
  const adults = text.match(/\b(\d{1,2}) (guests?|adults?)\b/i)
  const rooms = [...text.matchAll(/\bnumber of guests:? *(\d{1,2}) (guests?|adults?)/gi)]
  const party = rooms.length > 1 ? `${rooms.length} rooms · ${rooms.reduce((n, r) => n + +r[1]!, 0)} ${rooms[0]![2]!.toLowerCase()}` : adults && `${adults[1]} ${adults[2]!.toLowerCase()}`
  const cancel = apart.replace(/\n/g, ' ').match(/(?:you (?:may|can) )?cancel free of charge[^.]*/i)?.[0] ?? text.split(/\n|(?<=[a-z\]])\. (?=[A-Z])/).find((l) => l.length < 260 && /free cancellation|cancel (?:for free|before|by|until)|non-?refundable|cancellation is free/i.test(l))

  return {
    provider, cancelled, title, reference, start_date, start_time, end_date, end_time, total, status, payment_known: settled || !!due_date || !!due,
    due_date: settled ? null : due_date, due: settled ? null : due, link: found?.link ?? null,
    details: [host && `Hosted by ${line(host)}`, party].filter(Boolean).join(' · ') || null,
    directions: address, access_info: phone ? `Phone ${phone}` : null,
    notes: [cancel && `Cancellation: ${line(cancel)!.replace(/^cancellation(?: policy)?:? /i, '')}`, pin && `Booking.com PIN ${pin}`].filter(Boolean).join('\n') || null,
    at: gps ? { lat: (gps[1] === 'S' ? -1 : 1) * (+gps[2]! + +gps[3]! / 60), lng: (gps[4] === 'W' ? -1 : 1) * (+gps[5]! + +gps[6]! / 60) } : null,
  }
}
