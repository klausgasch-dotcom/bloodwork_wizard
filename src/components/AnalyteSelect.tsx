import type { Analyte } from '../lib/types'

export default function AnalyteSelect({ value, onChange, catalog, className = 'input-sm' }: {
  value: string | null
  onChange: (code: string | null) => void
  catalog: Analyte[]
  className?: string
}) {
  const groups = new Map<string, Analyte[]>()
  for (const a of catalog) {
    const g = groups.get(a.category) ?? []
    g.push(a)
    groups.set(a.category, g)
  }
  return (
    <select className={className} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">– nicht zugeordnet –</option>
      {[...groups].map(([cat, list]) => (
        <optgroup key={cat} label={cat}>
          {list.map((a) => (
            <option key={a.code} value={a.code}>{a.name}{a.unit ? ` [${a.unit}]` : ''}</option>
          ))}
        </optgroup>
      ))}
    </select>
  )
}
