import { differenceInCalendarDays, format, parseISO } from 'date-fns'

export const gbp = (n: number | null | undefined) =>
  '£' + Math.round(Number(n ?? 0)).toLocaleString('en-GB')

export const gbp2 = (n: number | null | undefined) =>
  '£' + Number(n ?? 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export const d = (iso: string) => parseISO(iso)
export const fmt = (iso: string, f: string) => format(parseISO(iso), f)
export const todayISO = () => format(new Date(), 'yyyy-MM-dd')
export const iso = (date: Date) => format(date, 'yyyy-MM-dd')

export const nights = (start: string, end: string) => Math.max(0, differenceInCalendarDays(parseISO(end), parseISO(start)))

export function dateRange(start: string, end: string) {
  const s = parseISO(start)
  const e = parseISO(end)
  if (s.getFullYear() === e.getFullYear() && s.getMonth() === e.getMonth())
    return `${format(s, 'd')} to ${format(e, 'd MMMM yyyy')}`
  return `${format(s, 'd MMM')} to ${format(e, 'd MMM yyyy')}`
}

export const initials = (name: string) =>
  name.split(/\s|&/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('')
