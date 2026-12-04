import { supabase } from './supabase'

const BUCKET = 'report-files'

export interface StoredFile { name: string; path: string; size: number }

const safeName = (n: string) => n.normalize('NFKD').replace(/[^\w.\-]+/g, '_').slice(-120)

export async function uploadOriginals(reportId: string, files: File[]) {
  const { data } = await supabase.auth.getUser()
  const uid = data.user!.id
  for (const f of files) {
    const path = `${uid}/${reportId}/${Date.now().toString(36)}-${safeName(f.name)}`
    const { error } = await supabase.storage.from(BUCKET).upload(path, f, { contentType: f.type || undefined, upsert: false })
    if (error) throw new Error(`Upload von ${f.name} fehlgeschlagen: ${error.message}`)
  }
}

export async function listOriginals(reportId: string): Promise<StoredFile[]> {
  const { data: auth } = await supabase.auth.getUser()
  const prefix = `${auth.user!.id}/${reportId}`
  const { data, error } = await supabase.storage.from(BUCKET).list(prefix, { limit: 100, sortBy: { column: 'name', order: 'asc' } })
  if (error) return []
  return (data ?? []).filter((o) => o.id).map((o) => ({
    name: o.name.replace(/^[a-z0-9]+-/, ''), path: `${prefix}/${o.name}`, size: (o.metadata as { size?: number } | null)?.size ?? 0,
  }))
}

export async function openOriginal(path: string) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 300)
  if (error || !data) throw error ?? new Error('Datei nicht verfügbar')
  window.open(data.signedUrl, '_blank', 'noopener')
}

export async function deleteOriginals(reportId: string) {
  const files = await listOriginals(reportId)
  if (files.length) await supabase.storage.from(BUCKET).remove(files.map((f) => f.path))
}

export async function deleteOriginal(path: string) {
  await supabase.storage.from(BUCKET).remove([path])
}
