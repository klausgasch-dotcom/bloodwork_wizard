import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLabData, statusOf } from '../lib/data'
import { ageAt } from '../lib/catalog'
import { persistentAbnormal, notableChanges } from '../lib/insights'
import { valuesToCsv, download } from '../lib/csv'
import { categoryOf } from '../lib/events'
import { fmt } from '../lib/units'
import TrendChart from '../components/TrendChart'
import { formatDate } from './Reports'

const MAX_COLS = 8

/** Print-optimised summary for the doctor (browser "Save as PDF") plus CSV download. */
export default function Export() {
  const { reports, values, seriesDefs, series, events, targets, profile, byCode, years } = useLabData()
  const persistent = persistentAbnormal(seriesDefs, series)
  const changes = notableChanges(seriesDefs, series).slice(0, 10)

  // default charts: persistently abnormal, notable changes, and parameters with targets
  const defaultCharts = useMemo(() => {
    const codes = new Set<string>([...persistent.map((p) => p.def.code), ...changes.map((c) => c.def.code), ...targets.keys()])
    return seriesDefs.filter((d) => codes.has(d.code) && (series.get(d.code)?.length ?? 0) >= 2).slice(0, 8).map((d) => d.code)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seriesDefs, series, targets])
  const [charts, setCharts] = useState<string[]>(defaultCharts)
  const [onlyAbnormal, setOnlyAbnormal] = useState(false)
  const [showDerived, setShowDerived] = useState(true)
  const [cols, setCols] = useState(MAX_COLS)

  const real = [...reports].sort((a, b) => a.report_date.localeCompare(b.report_date))
  const shownReports = real.slice(-cols)
  const rows = seriesDefs.filter((d) => {
    if (d.derived && !showDerived) return false
    const pts = (series.get(d.code) ?? []).filter((p) => shownReports.some((r) => r.id === p.reportId))
    if (!pts.length) return false
    if (onlyAbnormal) return pts.some((p) => ['low', 'high'].includes(statusOf(p.value, p.refLow, p.refHigh)))
    return true
  })
  const age = profile?.birth_date ? ageAt(profile.birth_date, new Date().toISOString().slice(0, 10)) : null

  const csv = () => download(`laborwerte-${new Date().toISOString().slice(0, 10)}.csv`, valuesToCsv(reports, values, byCode))

  return (
    <div className="mx-auto max-w-5xl bg-white p-6 print:max-w-none print:p-0">
      <style>{`@media print { @page { size: A4; margin: 12mm } body { background: #fff } .card { box-shadow: none !important; border-color: #e2e8f0 } }`}</style>

      <div className="no-print mb-6 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 print:hidden">
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/" className="text-sm text-brand-600">← Zurück</Link>
          <h1 className="mr-auto text-lg font-semibold">Arzt-Export</h1>
          <button className="btn-secondary" onClick={csv}>CSV herunterladen</button>
          <button className="btn-primary" onClick={() => window.print()}>Drucken / als PDF speichern</button>
        </div>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2">Spalten (letzte Berichte)
            <select className="input-sm w-16" value={cols} onChange={(e) => setCols(Number(e.target.value))}>
              {[4, 6, 8, 10].map((n) => <option key={n}>{n}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={onlyAbnormal} onChange={(e) => setOnlyAbnormal(e.target.checked)} /> nur je auffällige Parameter</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={showDerived} onChange={(e) => setShowDerived(e.target.checked)} /> abgeleitete Kennzahlen</label>
        </div>
        <details className="text-sm">
          <summary className="cursor-pointer text-slate-600">Verlaufskurven auswählen ({charts.length})</summary>
          <div className="mt-2 grid max-h-60 grid-cols-2 gap-1 overflow-auto sm:grid-cols-3">
            {seriesDefs.filter((d) => (series.get(d.code)?.length ?? 0) >= 2).map((d) => (
              <label key={d.code} className="flex items-center gap-2">
                <input type="checkbox" checked={charts.includes(d.code)}
                  onChange={() => setCharts(charts.includes(d.code) ? charts.filter((c) => c !== d.code) : [...charts, d.code])} />
                {d.name}
              </label>
            ))}
          </div>
        </details>
        <p className="text-xs text-slate-500">Tipp: Im Druckdialog „Als PDF speichern“ wählen. {years.length ? `Es gilt der Jahresfilter (${years.join(', ')}).` : ''} Die CSV enthält alle Werte der gewählten Jahre.</p>
      </div>

      <header className="mb-4 border-b border-slate-200 pb-3">
        <h1 className="text-2xl font-semibold">Laborwerte im Verlauf</h1>
        <p className="text-sm text-slate-600">
          {profile?.display_name ?? ''}
          {profile?.sex ? ` · ${profile.sex === 'f' ? 'weiblich' : 'männlich'}` : ''}
          {age != null ? ` · ${age} Jahre` : ''}
          {real.length ? ` · ${real.length} Berichte ${formatDate(real[0].report_date)} – ${formatDate(real[real.length - 1].report_date)}` : ''}
          {` · erstellt am ${new Date().toLocaleDateString('de-DE')}`}
        </p>
      </header>

      {(persistent.length > 0 || changes.length > 0) && (
        <section className="mb-5 grid gap-4 sm:grid-cols-2 print:grid-cols-2">
          {persistent.length > 0 && (
            <div>
              <h2 className="mb-1 font-semibold">Dauerhaft außerhalb des Referenzbereichs</h2>
              <ul className="text-sm">
                {persistent.map((p) => (
                  <li key={p.def.code}>{p.def.name}: {p.direction === 'high' ? 'erhöht' : 'erniedrigt'}, {p.count}× seit {formatDate(p.since)} (zuletzt {fmt(p.last.value, p.def.decimals)} {p.def.unit})</li>
                ))}
              </ul>
            </div>
          )}
          {changes.length > 0 && (
            <div>
              <h2 className="mb-1 font-semibold">Deutliche Veränderungen zuletzt</h2>
              <ul className="text-sm">
                {changes.map((c) => (
                  <li key={c.def.code}>{c.def.name}: {fmt(c.prev.value, c.def.decimals)} → {fmt(c.cur.value, c.def.decimals)} {c.def.unit} ({c.pct > 0 ? '+' : ''}{fmt(c.pct, 0)} %)</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      <section className="mb-5">
        <h2 className="mb-1 font-semibold">Werte{real.length > cols ? ` (letzte ${cols} Berichte)` : ''}</h2>
        <table className="w-full border-collapse text-[11px] leading-tight">
          <thead>
            <tr className="border-b-2 border-slate-300 text-left">
              <th className="py-1 pr-2">Parameter</th>
              <th className="pr-2 font-normal text-slate-500">Einheit</th>
              <th className="pr-2 font-normal text-slate-500">Referenz</th>
              {shownReports.map((r) => (
                <th key={r.id} className="px-1 text-right">{formatDate(r.report_date)}{r.extraction_method === 'vorwert' ? '*' : ''}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((d, i) => {
              const pts = series.get(d.code) ?? []
              const byReport = new Map(pts.map((p) => [p.reportId, p]))
              const last = pts[pts.length - 1]
              const header = i === 0 || d.category !== rows[i - 1].category
              const target = targets.get(d.code)
              return [
                header && <tr key={`h-${d.category}`}><td colSpan={shownReports.length + 3} className="pt-2 text-[10px] font-semibold uppercase tracking-wide text-slate-500">{d.category}</td></tr>,
                <tr key={d.code} className="border-b border-slate-100 break-inside-avoid">
                  <td className="py-0.5 pr-2">{d.name}</td>
                  <td className="pr-2 text-slate-500">{d.unit}</td>
                  <td className="pr-2 text-slate-500">
                    {last && (last.refLow != null || last.refHigh != null) ? `${last.refLow != null ? fmt(last.refLow, 3) : '<'}${last.refLow != null && last.refHigh != null ? '–' : ''}${last.refHigh != null ? fmt(last.refHigh, 3) : ''}` : ''}
                    {target && <span className="block text-[10px] text-brand-700">Ziel {target.target_low != null ? fmt(target.target_low, 3) : '≤'}{target.target_low != null && target.target_high != null ? '–' : ''}{target.target_high != null ? fmt(target.target_high, 3) : '+'}</span>}
                  </td>
                  {shownReports.map((r) => {
                    const p = byReport.get(r.id)
                    if (!p) return <td key={r.id} className="px-1 text-right text-slate-300">·</td>
                    const st = statusOf(p.value, p.refLow, p.refHigh)
                    return (
                      <td key={r.id} className={`px-1 text-right tabular-nums ${st === 'high' ? 'font-bold text-red-700' : st === 'low' ? 'font-bold text-amber-700' : ''}`}>
                        {p.comparator ?? ''}{fmt(p.value, d.decimals)}{st === 'high' ? ' ↑' : st === 'low' ? ' ↓' : ''}
                      </td>
                    )
                  })}
                </tr>,
              ]
            })}
          </tbody>
        </table>
        <p className="mt-1 text-[10px] text-slate-500">↑/↓ außerhalb des Referenzbereichs des jeweiligen Labors. * aus der Vorwert-Spalte eines späteren Befunds übernommen. Werte in einheitlichen Einheiten.</p>
      </section>

      {events.length > 0 && (
        <section className="mb-5 break-inside-avoid">
          <h2 className="mb-1 font-semibold">Ereignisse</h2>
          <ul className="text-sm">
            {[...events].sort((a, b) => a.event_date.localeCompare(b.event_date)).map((e) => (
              <li key={e.id}>{formatDate(e.event_date)}{e.end_date ? ` – ${formatDate(e.end_date)}` : ''}: {e.title} <span className="text-slate-500">({categoryOf(e.category).label}{e.notes ? `; ${e.notes}` : ''})</span></li>
            ))}
          </ul>
        </section>
      )}

      {charts.length > 0 && (
        <section>
          <h2 className="mb-2 font-semibold">Verläufe</h2>
          <div className="grid gap-3 sm:grid-cols-2 print:grid-cols-2">
            {charts.map((c) => {
              const def = seriesDefs.find((d) => d.code === c)
              return def ? <TrendChart key={c} def={def} points={series.get(c) ?? []} events={events} target={targets.get(c)} height={170} width={300} compact /> : null
            })}
          </div>
        </section>
      )}
      <p className="mt-6 text-[10px] text-slate-400">Erstellt mit Bloodwork Wizard. Automatisch erfasste Werte – maßgeblich sind die Originalbefunde der Labore. Keine medizinische Beratung.</p>
    </div>
  )
}
