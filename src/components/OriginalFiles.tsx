import { useEffect, useState } from 'react'
import { deleteOriginal, listOriginals, openOriginal, uploadOriginals, type StoredFile } from '../lib/files'

export default function OriginalFiles({ reportId }: { reportId: string }) {
  const [files, setFiles] = useState<StoredFile[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const load = () => listOriginals(reportId).then(setFiles)
  useEffect(() => { void load() }, [reportId]) // eslint-disable-line react-hooks/exhaustive-deps

  const add = async (list: FileList | null) => {
    if (!list?.length) return
    setBusy(true); setError(null)
    try { await uploadOriginals(reportId, [...list]); await load() }
    catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    finally { setBusy(false) }
  }

  if (files == null) return null
  return (
    <div className="card">
      <div className="mb-2 flex items-center gap-2">
        <h2 className="mr-auto font-semibold">Originale</h2>
        <label className={`btn-secondary px-2.5 py-1 ${busy ? 'opacity-50' : 'cursor-pointer'}`}>
          {busy ? 'Lade hoch…' : '+ Datei'}
          <input type="file" className="hidden" multiple accept="application/pdf,image/*" disabled={busy} onChange={(e) => add(e.target.files)} />
        </label>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!files.length && <p className="text-sm text-slate-500">Keine Originaldateien gespeichert.</p>}
      <ul className="divide-y divide-slate-100 text-sm">
        {files.map((f) => (
          <li key={f.path} className="flex items-center gap-2 py-1.5">
            <button className="flex-1 truncate text-left text-brand-600 hover:underline" onClick={() => openOriginal(f.path)}>{f.name}</button>
            <span className="text-xs text-slate-400">{Math.round(f.size / 1024)} KB</span>
            <button className="text-slate-400 hover:text-red-600" title="Löschen"
              onClick={async () => { if (confirm(`${f.name} löschen?`)) { await deleteOriginal(f.path); await load() } }}>✕</button>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-slate-400">Privat gespeichert; nur Sie haben Zugriff.</p>
    </div>
  )
}
