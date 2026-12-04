import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useLabData } from '../lib/data'
import { EVENT_CATEGORIES, categoryOf } from '../lib/events'
import type { EventCategory, LabEvent } from '../lib/types'
import { formatDate } from './Reports'

type Draft = Omit<LabEvent, 'id'> & { id?: string }
const empty = (): Draft => ({ event_date: new Date().toISOString().slice(0, 10), end_date: null, title: '', category: 'medikament', notes: null })

export default function Events() {
  const { events, reload } = useLabData()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [error, setError] = useState<string | null>(null)

  const save = async () => {
    if (!draft || !draft.title.trim()) return
    setError(null)
    const row = { event_date: draft.event_date, end_date: draft.end_date || null, title: draft.title.trim(), category: draft.category, notes: draft.notes?.trim() || null }
    const { error } = draft.id
      ? await supabase.from('lab_events').update(row).eq('id', draft.id)
      : await supabase.from('lab_events').insert(row)
    if (error) { setError(error.message); return }
    setDraft(null)
    await reload()
  }
  const remove = async (id: string) => {
    if (!confirm('Ereignis löschen?')) return
    await supabase.from('lab_events').delete().eq('id', id)
    await reload()
  }

  const sorted = [...events].sort((a, b) => b.event_date.localeCompare(a.event_date))

  return (
    <div className="max-w-3xl space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Ereignisse</h1>
        {!draft && <button className="btn-primary" onClick={() => setDraft(empty())}>+ Ereignis</button>}
      </div>
      <p className="text-sm text-slate-500">
        Medikamente, Nahrungsergänzung, Infekte oder Lebensstil-Änderungen. Sie erscheinen als senkrechte Markierung in den Verlaufskurven
        und fließen in die KI-Zusammenfassung ein.
      </p>

      {draft && (
        <div className="card space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="label">Bezeichnung *</label>
              <input className="input" autoFocus value={draft.title} placeholder="z. B. Vitamin D 2000 IE täglich"
                onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
            </div>
            <div>
              <label className="label">Art</label>
              <select className="input" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value as EventCategory })}>
                {EVENT_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="label">Beginn *</label>
                <input type="date" className="input" value={draft.event_date} onChange={(e) => setDraft({ ...draft, event_date: e.target.value })} />
              </div>
              <div>
                <label className="label">Ende</label>
                <input type="date" className="input" value={draft.end_date ?? ''} onChange={(e) => setDraft({ ...draft, end_date: e.target.value || null })} />
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className="label">Notiz</label>
              <input className="input" value={draft.notes ?? ''} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
            </div>
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <button className="btn-secondary" onClick={() => setDraft(null)}>Abbrechen</button>
            <button className="btn-primary" disabled={!draft.title.trim() || !draft.event_date} onClick={save}>Speichern</button>
          </div>
        </div>
      )}

      {!sorted.length && !draft && <div className="card text-slate-500">Noch keine Ereignisse erfasst.</div>}
      <ul className="space-y-2">
        {sorted.map((e) => {
          const c = categoryOf(e.category)
          return (
            <li key={e.id} className="card flex items-start gap-3 py-3">
              <span className="mt-1.5 inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c.color }} />
              <div className="flex-1">
                <div className="font-medium">{e.title}</div>
                <div className="text-sm text-slate-500">
                  {c.label} · {formatDate(e.event_date)}{e.end_date ? ` – ${formatDate(e.end_date)}` : ''}
                </div>
                {e.notes && <div className="mt-1 text-sm text-slate-600">{e.notes}</div>}
              </div>
              <button className="text-sm text-brand-600" onClick={() => setDraft({ ...e })}>Bearbeiten</button>
              <button className="text-sm text-slate-400 hover:text-red-600" onClick={() => remove(e.id)}>Löschen</button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
