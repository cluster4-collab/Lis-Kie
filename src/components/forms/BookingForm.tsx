import { useState, type ReactNode } from 'react'
import { supabase } from '../../lib/supabase'
import { useData } from '../../lib/data'
import { KIND_META, STAY_KINDS, type Booking, type BookingKind, type BookingStatus } from '../../lib/types'
import { deleteAttachment, displayName, uploadAttachments, useAttachments } from '../../lib/attachments'
import { ErrorText, Field, Modal, Seg } from '../ui'

const KINDS: BookingKind[] = ['flight', 'airbnb', 'booking', 'swap', 'train', 'car', 'other']

export interface FoundPhotos { images: string[]; source: 'listing' | 'search' | 'similar' | 'none'; query?: string }

/** Photos from the listing page, or found by searching for the property name and place. */
export async function fetchListingPhotos(link: string, name: string, place: string): Promise<FoundPhotos> {
  const r = await supabase.functions.invoke('listing-photos', { body: { url: link || undefined, name, place } })
  if (r.error) {
    const j = await (r.error as { context?: Response }).context?.json?.().catch(() => null)
    throw new Error(j?.error ?? 'Could not get photos just now.')
  }
  const found = r.data as FoundPhotos
  if (!found?.images?.length) throw new Error('No photos found. Check the property name, or paste photo links instead.')
  return found
}

interface Props {
  onClose: () => void
  existing?: Booking
  tripId?: string | null
  kind?: BookingKind
  /** Details read from a confirmation. They fill the form, over the saved values when there's an existing booking. */
  draft?: Partial<Booking>
  /** Shown above the form, for example what to check after an import. */
  notice?: ReactNode
  /** Files to attach on save, for example the confirmation that was imported. */
  attach?: File[]
  onSaved?: (tripId: string | null, bookingId: string) => void
}

export function BookingForm({ onClose, existing: saved, tripId, kind: initialKind, draft, notice, attach, onSaved }: Props) {
  const existing = saved || draft ? { ...saved, ...draft } as Partial<Booking> : undefined
  const { remove, trips, reload } = useData()
  const [kind, setKind] = useState<BookingKind>(existing?.kind ?? initialKind ?? 'flight')
  const [trip_id, setTripId] = useState(existing?.trip_id ?? tripId ?? '')
  const trip = trips.find((t) => t.id === trip_id)
  const [title, setTitle] = useState(existing?.title ?? '')
  const [details, setDetails] = useState(existing?.details ?? '')
  const [reference, setReference] = useState(existing?.reference ?? '')
  const [start, setStart] = useState(existing?.start_date ?? trip?.start_date ?? '')
  const [startTime, setStartTime] = useState(existing?.start_time ?? '')
  const [end, setEnd] = useState(existing?.end_date ?? '')
  const [endTime, setEndTime] = useState(existing?.end_time ?? '')
  const [cost, setCost] = useState(existing?.cost != null ? String(existing.cost) : '')
  const [status, setStatus] = useState<BookingStatus>(existing?.status ?? 'paid')
  const [dueDate, setDueDate] = useState(existing?.due_date ?? '')
  const [dueAmount, setDueAmount] = useState(existing?.due_amount != null ? String(existing.due_amount) : '')
  const [link, setLink] = useState(existing?.link ?? '')
  const [directions, setDirections] = useState(existing?.directions ?? '')
  const [access, setAccess] = useState(existing?.access_info ?? '')
  const [notes, setNotes] = useState(existing?.notes ?? '')
  const [images, setImages] = useState<string[]>(existing?.images ?? [])
  const [photoUrl, setPhotoUrl] = useState('')
  const [newFiles, setNewFiles] = useState<File[]>(attach ?? [])
  const { files, refresh } = useAttachments(saved?.id)
  const [busy, setBusy] = useState(false)
  const [photoNote, setPhotoNote] = useState<string | null>(null)
  const [fetching, setFetching] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const isStay = STAY_KINDS.includes(kind)
  const isSwap = kind === 'swap'
  const isTravel = kind === 'flight' || kind === 'train'

  async function getPhotos() {
    if (!link && !title.trim()) return setError('Add the property name or the listing link first.')
    setFetching(true); setError(null); setPhotoNote(null)
    try {
      const found = await fetchListingPhotos(link, title.trim(), trip?.place ?? '')
      setImages((prev) => Array.from(new Set([...prev, ...found.images])))
      setPhotoNote(found.source === 'listing' ? null
        : found.source === 'search' ? `The listing page didn't share its photos, so these come from a web search for “${found.query}”. Remove any that aren't right.`
        : `We couldn't find photos of this exact place, so these are similar ones from ${trip?.place ?? 'the area'}. Swap them for your own when you can.`)
    }
    catch (e) { setError((e as Error).message) }
    setFetching(false)
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim() || !start) return setError('Add a title and a date.')
    setBusy(true); setError(null)
    try {
      const row = {
        kind, trip_id: trip_id || null, title: title.trim(), details: details.trim() || null,
        reference: reference.trim() || null, start_date: start, start_time: startTime || null, end_date: end || null,
        end_time: endTime || null, cost: Number(cost) || 0, status: isSwap && !Number(cost) ? 'swap' : status,
        due_date: status === 'booked' ? dueDate || null : null,
        due_amount: status === 'booked' && dueAmount ? Number(dueAmount) : null, link: link.trim() || null,
        directions: directions.trim() || null, access_info: access.trim() || null, notes: notes.trim() || null, images,
        ...(draft ? { listing: draft.listing ?? null } : {}),
      }
      const id = saved?.id ?? crypto.randomUUID()
      const { error } = saved
        ? await supabase.from('bookings').update(row).eq('id', id)
        : await supabase.from('bookings').insert({ id, ...row })
      if (error) throw new Error(error.message)
      if (newFiles.length) await uploadAttachments(id, newFiles)
      await reload()
      if (onSaved) onSaved(row.trip_id, id)
      else onClose()
    } catch (err) { setError((err as Error).message); setBusy(false) }
  }

  return (
    <Modal title={draft ? 'Check and save' : saved ? 'Edit booking' : 'Add a booking'} onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-4">
        {notice}
        <div className="flex flex-wrap gap-2">
          {KINDS.map((k) => <button type="button" key={k} className="pill" aria-pressed={k === kind} onClick={() => setKind(k)}>{KIND_META[k].label}</button>)}
        </div>
        <Field label="Trip">
          <select className="input" value={trip_id} onChange={(e) => setTripId(e.target.value)}>
            <option value="">Not part of a trip</option>
            {trips.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </Field>
        <Field label={kind === 'flight' ? 'From and to' : isSwap ? 'Who you swap with' : isStay ? 'Place name' : 'What'}>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)}
            placeholder={kind === 'flight' ? 'London Heathrow to Lisbon' : isSwap ? 'Swap with the … family' : isStay ? 'Alfama loft' : ''} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={isStay ? 'Check in' : kind === 'car' ? 'Pick up' : 'Date'}><input type="date" className="input" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
          <Field label="Time"><input type="time" className="input" value={startTime} onChange={(e) => setStartTime(e.target.value)} /></Field>
          {(isStay || kind === 'car' || kind === 'flight') && <>
            <Field label={isStay ? 'Check out' : kind === 'car' ? 'Drop off' : 'Arrives (if a different day)'}><input type="date" className="input" value={end} min={start} onChange={(e) => setEnd(e.target.value)} /></Field>
            <Field label="Time"><input type="time" className="input" value={endTime} onChange={(e) => setEndTime(e.target.value)} /></Field>
          </>}
        </div>
        <Field label={isTravel ? 'Seats, bags, terminal' : isSwap ? 'Their dates at ours, house rules' : 'Short details'}>
          <input className="input" value={details} onChange={(e) => setDetails(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Booking reference"><input className="input" value={reference} onChange={(e) => setReference(e.target.value)} /></Field>
          <Field label={isSwap ? 'Cost or deposit (£)' : 'Total cost (£)'}><input className="input" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value.replace(/[^0-9.]/g, ''))} /></Field>
        </div>
        {!(isSwap && !Number(cost)) && (
          <div>
            <span className="label">Status</span>
            <Seg value={status} onChange={setStatus} options={[
              { value: 'estimate', label: 'Not booked yet' },
              { value: 'booked', label: 'Booked, money due' },
              { value: 'paid', label: 'Paid' },
            ]} />
          </div>
        )}
        {status === 'booked' && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Payment due on"><input type="date" className="input" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
            <Field label="Amount due (£)"><input className="input" inputMode="decimal" value={dueAmount} onChange={(e) => setDueAmount(e.target.value.replace(/[^0-9.]/g, ''))} placeholder={cost} /></Field>
          </div>
        )}

        {(isStay || kind === 'car') && (
          <div className="space-y-3 rounded-2xl bg-grey-tint p-4">
            <p className="text-sm font-bold">Arrival notes</p>
            <Field label="How to get there"><textarea className="input" rows={3} value={directions} onChange={(e) => setDirections(e.target.value)} placeholder="Metro to Baixa-Chiado, then 5 min uphill. Blue door next to the bakery." /></Field>
            <Field label="Access codes and check-in"><textarea className="input font-mono" rows={2} value={access} onChange={(e) => setAccess(e.target.value)} placeholder="Lockbox 4821 · Wi-Fi: name / password · host phone" /></Field>
          </div>
        )}
        <Field label={isTravel ? 'Notes (check-in opens, gate, lounge, transfer)' : 'Notes'}>
          <textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>

        <div className="space-y-2">
          <Field label={isStay ? 'Listing link (Airbnb, Booking.com…)' : 'Link'}><input className="input" type="url" value={link} onChange={(e) => setLink(e.target.value)} /></Field>
          {isStay && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn-ghost" disabled={fetching || (!link && !title.trim())} onClick={getPhotos}>{fetching ? 'Finding photos…' : link ? 'Get photos' : 'Find photos by name'}</button>
                <input className="input flex-1" type="url" placeholder="…or paste a photo link" value={photoUrl} onChange={(e) => setPhotoUrl(e.target.value)} />
                <button type="button" className="btn-ghost" disabled={!photoUrl} onClick={() => { setImages([...images, photoUrl.trim()]); setPhotoUrl('') }}>Add</button>
              </div>
              {photoNote && <p className="rounded-xl bg-sand px-3 py-2 text-xs">{photoNote}</p>}
              {images.length > 0 && (
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {images.map((src) => (
                    <div key={src} className="relative shrink-0">
                      <img src={src} alt="" referrerPolicy="no-referrer" className="h-20 w-28 rounded-lg object-cover" onError={() => setImages((prev) => prev.filter((x) => x !== src))} />
                      <button type="button" aria-label="Remove photo" className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-white/90 text-xs" onClick={() => setImages(images.filter((x) => x !== src))}>✕</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <span className="label">{isTravel ? 'Boarding passes and tickets' : 'Documents (confirmations, tickets, house manual)'}</span>
          {files.length > 0 && (
            <ul className="space-y-1 text-sm">
              {files.map((f) => (
                <li key={f.path} className="flex items-center gap-2">
                  <span className="truncate">📎 {displayName(f.name)}</span>
                  <button type="button" className="ml-auto text-xs text-rose-dark underline" onClick={async () => { if (confirm('Remove this file?')) { await deleteAttachment(f.path); refresh() } }}>Remove</button>
                </li>
              ))}
            </ul>
          )}
          <input type="file" multiple accept="image/*,application/pdf,.pkpass" className="block w-full text-sm file:mr-3 file:rounded-xl file:border-0 file:bg-grey-tint file:px-3 file:py-2 file:font-semibold"
            onChange={(e) => setNewFiles([...(attach ?? []), ...Array.from(e.target.files ?? [])])} />
          {newFiles.length > 0 && <p className="text-xs text-muted">{newFiles.length} file{newFiles.length > 1 ? 's' : ''} will upload when you save.</p>}
        </div>

        <ErrorText error={error} />
        <div className="flex gap-2 pt-2">
          {saved && !draft && (
            <button type="button" className="btn-ghost text-rose-dark" disabled={busy}
              onClick={async () => { if (confirm('Delete this booking?')) { await remove('bookings', saved.id); onClose() } }}>
              Delete
            </button>
          )}
          <button className="btn-primary flex-1" disabled={busy}>{busy ? 'Saving…' : 'Save booking'}</button>
        </div>
      </form>
    </Modal>
  )
}
