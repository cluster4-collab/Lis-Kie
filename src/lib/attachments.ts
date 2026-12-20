import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'

export interface Attachment { name: string; path: string; size: number }

const BUCKET = 'attachments'

export async function listAttachments(bookingId: string): Promise<Attachment[]> {
  const { data, error } = await supabase.storage.from(BUCKET).list(bookingId, { sortBy: { column: 'created_at', order: 'asc' } })
  if (error) throw new Error(error.message)
  return (data ?? []).filter((f) => f.name !== '.emptyFolderPlaceholder').map((f) => ({ name: f.name, path: `${bookingId}/${f.name}`, size: f.metadata?.size ?? 0 }))
}

export async function uploadAttachments(bookingId: string, files: File[]) {
  for (const f of files) {
    const safe = f.name.replace(/[^\w.\- ]+/g, '_')
    const { error } = await supabase.storage.from(BUCKET).upload(`${bookingId}/${Date.now()}-${safe}`, f, { upsert: false, contentType: f.type || undefined })
    if (error) throw new Error(error.message)
  }
}

export async function openAttachment(path: string) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 60 * 10)
  if (error) throw new Error(error.message)
  window.open(data.signedUrl, '_blank', 'noopener')
}

export async function deleteAttachment(path: string) {
  const { error } = await supabase.storage.from(BUCKET).remove([path])
  if (error) throw new Error(error.message)
}

export const displayName = (name: string) => name.replace(/^\d{10,}-/, '')

export function useAttachments(bookingId: string | undefined) {
  const [files, setFiles] = useState<Attachment[]>([])
  const refresh = useCallback(async () => {
    if (!bookingId) return setFiles([])
    try { setFiles(await listAttachments(bookingId)) } catch { setFiles([]) }
  }, [bookingId])
  useEffect(() => { refresh() }, [refresh])
  return { files, refresh }
}
