import { useState } from 'react'
import type { SeriesDef } from '../lib/types'

export default function SeriesPicker({ defs, selected, onChange, max, counts }: {
  defs: SeriesDef[]
  selected: string[]
  onChange: (codes: string[]) => void
  max?: number
  counts?: Map<string, number>
}) {
  const [q, setQ] = useState('')
  const filtered = defs.filter((d) => !q || d.name.toLowerCase().includes(q.toLowerCase()) || d.code.toLowerCase().includes(q.toLowerCase()))
  const groups = new Map<string, SeriesDef[]>()
  for (const d of filtered) groups.set(d.category, [...(groups.get(d.category) ?? []), d])
  const toggle = (code: string) => {
    if (selected.includes(code)) onChange(selected.filter((c) => c !== code))
    else if (!max || selected.length < max) onChange([...selected, code])
  }
  return (
    <div className="space-y-2">
      <input className="input" placeholder="Parameter suchen…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
        {[...groups].map(([cat, list]) => (
          <div key={cat}>
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">{cat}</div>
            {list.map((d) => (
              <label key={d.code} className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-slate-50">
                <input type="checkbox" checked={selected.includes(d.code)} onChange={() => toggle(d.code)}
                  disabled={!!max && selected.length >= max && !selected.includes(d.code)} />
                <span className="flex-1">{d.name}</span>
                {counts && <span className="text-xs text-slate-400">{counts.get(d.code) ?? 0}×</span>}
              </label>
            ))}
          </div>
        ))}
        {!filtered.length && <p className="text-sm text-slate-400">Keine Treffer.</p>}
      </div>
      {max && <p className="text-xs text-slate-400">Maximal {max} gleichzeitig.</p>}
    </div>
  )
}
