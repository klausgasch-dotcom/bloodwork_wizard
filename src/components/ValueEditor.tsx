import { useState } from 'react'
import AnalyteSelect from './AnalyteSelect'
import { emptyRow, formatResult, parseNumber, parseResult, type EditableRow } from '../lib/reports'
import type { Analyte } from '../lib/types'
import { isUnitCompatible, toCanonical, fmt } from '../lib/units'
import { statusOf } from '../lib/data'

function NumInput({ value, onChange, placeholder }: { value: number | null; onChange: (v: number | null) => void; placeholder?: string }) {
  const [text, setText] = useState(value == null ? '' : String(value).replace('.', ','))
  return (
    <input className="input-sm w-20 text-right" value={text} placeholder={placeholder}
      onChange={(e) => setText(e.target.value)} onBlur={() => onChange(parseNumber(text))} />
  )
}

function ResultInput({ row, onChange }: { row: EditableRow; onChange: (p: Partial<EditableRow>) => void }) {
  const [text, setText] = useState(formatResult(row))
  return (
    <input className="input-sm w-24 text-right font-medium" value={text}
      onChange={(e) => setText(e.target.value)} onBlur={() => onChange(parseResult(text))} />
  )
}

export default function ValueEditor({ rows, setRows, catalog }: {
  rows: EditableRow[]
  setRows: (rows: EditableRow[]) => void
  catalog: Analyte[]
}) {
  const byCode = new Map(catalog.map((a) => [a.code, a]))
  const update = (key: string, patch: Partial<EditableRow>) => setRows(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  const unmapped = rows.filter((r) => !r.analyte_code && r.raw_name.trim()).length

  return (
    <div>
      {unmapped > 0 && (
        <p className="mb-2 text-sm text-amber-700">
          {unmapped} Wert(e) sind keinem Katalog-Parameter zugeordnet. Sie werden gespeichert, erscheinen aber nicht in Verläufen.
          Manuelle Zuordnungen merkt sich die App für künftige Berichte.
        </p>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
              <th className="py-2 pr-2">Parameter (Bericht)</th>
              <th className="py-2 pr-2">Zuordnung</th>
              <th className="py-2 pr-2 text-right">Ergebnis</th>
              <th className="py-2 pr-2">Einheit</th>
              <th className="py-2 pr-2 text-right">Ref. min</th>
              <th className="py-2 pr-2 text-right">Ref. max</th>
              <th className="py-2 pr-2">Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const a = r.analyte_code ? byCode.get(r.analyte_code) : undefined
              const unitOk = !a || isUnitCompatible(a, r.unit)
              const st = r.value != null ? statusOf(r.value, r.ref_low, r.ref_high) : 'unknown'
              const implausible = r.value != null && (
                (r.ref_high != null && r.ref_high > 0 && r.value > r.ref_high * 5) ||
                (r.ref_low != null && r.ref_low > 0 && r.value < r.ref_low / 5))
              const canon = a && unitOk && r.unit && a.unit !== r.unit ? toCanonical(a, r.value, r.unit) : null
              return (
                <tr key={r.key} className={`border-b border-slate-100 ${!r.analyte_code ? 'bg-amber-50/50' : ''}`}>
                  <td className="py-1.5 pr-2">
                    <input className="input-sm" value={r.raw_name} onChange={(e) => update(r.key, { raw_name: e.target.value })} />
                  </td>
                  <td className="py-1.5 pr-2">
                    <AnalyteSelect value={r.analyte_code} catalog={catalog}
                      onChange={(code) => update(r.key, { analyte_code: code, manualMapping: true })} />
                    {!unitOk && <div className="mt-0.5 text-xs text-red-600">Einheit nicht umrechenbar in {a!.unit}</div>}
                  </td>
                  <td className="py-1.5 pr-2 text-right">
                    <ResultInput key={`${r.key}-${formatResult(r)}`} row={r} onChange={(p) => update(r.key, p)} />
                    {canon != null && <div className="text-xs text-slate-400">= {fmt(canon, a!.decimals + 1)} {a!.unit}</div>}
                    {!!r.previous?.length && (
                      <div className="text-xs text-slate-400" title="Vorwerte laut Bericht">
                        {r.previous.map((p) => `${p.comparator ?? ''}${p.value != null ? String(p.value).replace('.', ',') : p.value_text ?? ''}${p.date ? ` (${p.date.slice(8, 10)}.${p.date.slice(5, 7)}.${p.date.slice(2, 4)})` : ''}`).join(', ')}
                      </div>
                    )}
                    {implausible && <div className="text-xs font-medium text-red-600" title="Weit außerhalb des Referenzbereichs – Komma vergessen oder Einheit falsch?">prüfen!</div>}
                  </td>
                  <td className="py-1.5 pr-2">
                    <input className="input-sm w-24" value={r.unit ?? ''} onChange={(e) => update(r.key, { unit: e.target.value || null })} />
                  </td>
                  <td className="py-1.5 pr-2 text-right">
                    <NumInput key={`${r.key}-lo-${r.ref_low}`} value={r.ref_low} onChange={(v) => update(r.key, { ref_low: v })} />
                  </td>
                  <td className="py-1.5 pr-2 text-right">
                    <NumInput key={`${r.key}-hi-${r.ref_high}`} value={r.ref_high} onChange={(v) => update(r.key, { ref_high: v })} />
                  </td>
                  <td className="py-1.5 pr-2">
                    {st === 'high' && <span className="pill-high">hoch</span>}
                    {st === 'low' && <span className="pill-low">niedrig</span>}
                    {st === 'ok' && <span className="pill-ok">ok</span>}
                    {st === 'unknown' && r.flag && <span className="pill-high">{r.flag}</span>}
                  </td>
                  <td className="py-1.5 text-right">
                    <button className="px-2 text-slate-400 hover:text-red-600" title="Zeile entfernen"
                      onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>✕</button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <button className="btn-secondary mt-3" onClick={() => setRows([...rows, emptyRow(rows.length)])}>+ Zeile hinzufügen</button>
    </div>
  )
}
