import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLabData, statusOf } from '../lib/data'
import { fmt } from '../lib/units'
import { formatDate } from './Reports'

export default function Overview() {
  const { reports, seriesDefs, series, allReports, setYears } = useLabData()
  const [category, setCategory] = useState('')
  const [onlyAbnormal, setOnlyAbnormal] = useState(false)
  const [q, setQ] = useState('')
  const cols = useMemo(() => [...reports].sort((a, b) => a.report_date.localeCompare(b.report_date)), [reports])
  const categories = [...new Set(seriesDefs.map((d) => d.category))]

  const rows = seriesDefs.filter((d) => {
    if (category && d.category !== category) return false
    if (q && !d.name.toLowerCase().includes(q.toLowerCase())) return false
    if (onlyAbnormal) {
      return (series.get(d.code) ?? []).some((p) => ['low', 'high'].includes(statusOf(p.value, p.refLow, p.refHigh)))
    }
    return true
  })

  if (!reports.length && allReports.length) {
    return <div className="card">Keine Berichte in den gewählten Jahren. <button className="text-brand-600" onClick={() => setYears([])}>Alle Jahre anzeigen</button></div>
  }
  if (!reports.length) return <div className="card">Noch keine Berichte. <Link to="/neu" className="text-brand-600">Bericht einlesen</Link></div>

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <h1 className="mr-auto text-2xl font-semibold">Übersicht</h1>
        <Link to="/export" className="btn-secondary">Arzt-Export</Link>
        <input className="input w-48" placeholder="Suchen…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input w-56" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">Alle Gruppen</option>
          {categories.map((c) => <option key={c}>{c}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={onlyAbnormal} onChange={(e) => setOnlyAbnormal(e.target.checked)} /> nur je auffällig gewesene
        </label>
      </div>
      <p className="text-sm text-slate-500">
        Alle Werte aller Berichte nebeneinander, in einheitlichen Einheiten. <span className="pill-high">rot</span> = über, <span className="pill-low">gelb</span> = unter dem Referenzbereich.
      </p>
      <div className="card overflow-auto p-0">
        <table className="text-sm">
          <thead className="sticky top-0 z-10 bg-white">
            <tr className="border-b border-slate-200">
              <th className="sticky left-0 z-20 min-w-[220px] bg-white px-3 py-2 text-left">Parameter</th>
              <th className="px-2 py-2 text-left text-xs font-normal text-slate-400">Einheit</th>
              {cols.map((r) => (
                <th key={r.id} className="min-w-[84px] px-2 py-2 text-right font-medium">
                  <Link to={`/bericht/${r.id}`} className="hover:text-brand-600" title={r.title ?? ''}>{formatDate(r.report_date)}</Link>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((d, i) => {
              const pts = series.get(d.code) ?? []
              const byReport = new Map(pts.map((p) => [p.reportId, p]))
              const header = i === 0 || d.category !== rows[i - 1].category
              return [
                header && (
                  <tr key={`h-${d.category}`} className="bg-slate-50">
                    <td colSpan={cols.length + 2} className="sticky left-0 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{d.category}</td>
                  </tr>
                ),
                <tr key={d.code} className="border-b border-slate-100 hover:bg-slate-50/60">
                  <td className="sticky left-0 bg-white px-3 py-1.5">
                    <Link to={`/verlauf?c=${d.code}`} className="hover:text-brand-600">{d.name}</Link>
                  </td>
                  <td className="px-2 text-xs text-slate-400">{d.unit}</td>
                  {cols.map((r) => {
                    const p = byReport.get(r.id)
                    if (!p) return <td key={r.id} className="px-2 text-right text-slate-200">·</td>
                    const st = statusOf(p.value, p.refLow, p.refHigh)
                    const cls = st === 'high' ? 'bg-red-50 text-red-700 font-semibold' : st === 'low' ? 'bg-amber-50 text-amber-800 font-semibold' : ''
                    return (
                      <td key={r.id} className={`px-2 py-1.5 text-right tabular-nums ${cls}`}
                        title={`Referenz ${fmt(p.refLow, 3)} – ${fmt(p.refHigh, 3)}`}>
                        {p.comparator ?? ''}{fmt(p.value, d.decimals)}
                      </td>
                    )
                  })}
                </tr>,
              ]
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
