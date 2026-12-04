import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useLabData } from '../lib/data'
import { deleteReport, formatResult, newKey, saveReport, type EditableRow, type ReportMeta } from '../lib/reports'
import { StatusPill, valueStatus } from '../lib/status'
import { fmt } from '../lib/units'
import { DERIVED } from '../lib/derived'
import ValueEditor from '../components/ValueEditor'
import ReportMetaForm from '../components/ReportMetaForm'
import Sparkline from '../components/Sparkline'
import ReportSummary from '../components/ReportSummary'
import OriginalFiles from '../components/OriginalFiles'
import { deleteOriginals } from '../lib/files'
import { formatDate } from './Reports'

export default function ReportDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { allReports, allValues: values, catalog, byCode, series, reload } = useLabData()
  const report = allReports.find((r) => r.id === id)
  const vs = useMemo(() => values.filter((v) => v.report_id === id), [values, id])
  const [editing, setEditing] = useState(false)
  const [rows, setRows] = useState<EditableRow[]>([])
  const [meta, setMeta] = useState<ReportMeta | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!report) return <div className="card">Bericht nicht gefunden. <Link className="text-brand-600" to="/berichte">Zurück</Link></div>

  const startEdit = () => {
    setRows(vs.map((v) => ({ ...v, key: newKey() })))
    setMeta({ report_date: report.report_date, lab_name: report.lab_name ?? '', title: report.title ?? '', notes: report.notes ?? '', extraction_method: report.extraction_method })
    setEditing(true)
  }

  const save = async () => {
    setBusy(true); setError(null)
    try { await saveReport(meta!, rows, byCode, report.id); await reload(); setEditing(false) }
    catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    finally { setBusy(false) }
  }

  const remove = async () => {
    if (!confirm('Bericht mit allen Werten löschen?')) return
    await deleteOriginals(report.id).catch(() => undefined)
    await deleteReport(report.id); await reload(); navigate('/berichte')
  }

  // group by category, catalog order; unmapped at the end
  const groups = new Map<string, typeof vs>()
  const sortedVs = [...vs].sort((a, b) => (byCode.get(a.analyte_code ?? '')?.sort_order ?? 1e9) - (byCode.get(b.analyte_code ?? '')?.sort_order ?? 1e9) || a.sort_order - b.sort_order)
  for (const v of sortedVs) {
    const cat = (v.analyte_code && byCode.get(v.analyte_code)?.category) || 'Nicht zugeordnet'
    groups.set(cat, [...(groups.get(cat) ?? []), v])
  }

  const prevOf = (code: string | null) => {
    if (!code) return undefined
    const pts = series.get(code) ?? []
    const idx = pts.findIndex((p) => p.reportId === report.id)
    return idx > 0 ? pts[idx - 1] : undefined
  }

  const derivedHere = DERIVED.map((d) => ({ d, p: series.get(d.code)?.find((p) => p.reportId === report.id) })).filter((x) => x.p)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/berichte" className="text-sm text-brand-600">← Alle Berichte</Link>
          <h1 className="text-2xl font-semibold">{report.title || 'Laborbericht'} · {formatDate(report.report_date)}</h1>
          <p className="text-sm text-slate-500">{[report.lab_name, report.notes].filter(Boolean).join(' · ')}</p>
        </div>
        {!editing && (
          <div className="flex gap-2">
            <button className="btn-secondary" onClick={startEdit}>Bearbeiten</button>
            <button className="btn-danger" onClick={remove}>Löschen</button>
          </div>
        )}
      </div>
      {error && <div className="card border-red-200 bg-red-50 text-sm text-red-700">{error}</div>}

      {editing && meta ? (
        <>
          <div className="card"><ReportMetaForm meta={meta} setMeta={setMeta} /></div>
          <div className="card"><ValueEditor rows={rows} setRows={setRows} catalog={catalog} /></div>
          <div className="flex justify-end gap-2">
            <button className="btn-secondary" onClick={() => setEditing(false)}>Abbrechen</button>
            <button className="btn-primary" disabled={busy} onClick={save}>{busy ? 'Speichere…' : 'Speichern'}</button>
          </div>
        </>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
            <ReportSummary reportId={report.id} />
            <OriginalFiles reportId={report.id} />
          </div>
          {[...groups].map(([cat, list]) => (
            <div key={cat} className="card overflow-x-auto">
              <h2 className="mb-2 font-semibold">{cat}</h2>
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase tracking-wide text-slate-500">
                    <th className="py-1.5">Parameter</th><th className="text-right">Ergebnis</th><th className="pl-2">Einheit</th>
                    <th>Referenz</th><th>Status</th><th className="text-right">Vorwert</th><th className="pl-4">Verlauf</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((v) => {
                    const a = v.analyte_code ? byCode.get(v.analyte_code) : undefined
                    const prev = prevOf(v.analyte_code)
                    const cur = v.value_canonical
                    const delta = prev && cur != null && prev.value ? ((cur - prev.value) / Math.abs(prev.value)) * 100 : null
                    return (
                      <tr key={v.id} className="border-b border-slate-100">
                        <td className="py-1.5">
                          {a ? <Link className="hover:text-brand-600" to={`/verlauf?c=${a.code}`} title={a.description ?? undefined}>{a.name}</Link> : v.raw_name}
                          {a?.description && <InfoTip text={a.description} />}
                          {a && a.name !== v.raw_name && <span className="ml-1 text-xs text-slate-400">({v.raw_name})</span>}
                        </td>
                        <td className="text-right font-medium">{formatResult(v).replace('.', ',')}</td>
                        <td className="pl-2 text-slate-500">{v.unit}</td>
                        <td className="text-slate-500">{v.ref_text || formatRange(v.ref_low, v.ref_high)}</td>
                        <td><StatusPill s={valueStatus(v)} /></td>
                        <td className="text-right text-slate-500">
                          {prev ? (
                            <span title={formatDate(prev.date)}>
                              {fmt(prev.value, (a?.decimals ?? 1) + 1)}
                              {delta != null && <span className="ml-1 text-xs text-slate-400">{delta > 0 ? '▲' : '▼'}{fmt(Math.abs(delta), 0)} %</span>}
                            </span>
                          ) : '–'}
                        </td>
                        <td className="pl-4">{a && <Sparkline points={series.get(a.code) ?? []} activeReportId={report.id} />}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ))}
          {derivedHere.length > 0 && (
            <div className="card">
              <h2 className="mb-2 font-semibold">Abgeleitete Kennzahlen</h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {derivedHere.map(({ d, p }) => {
                  const st = p!.refLow != null && p!.value < p!.refLow ? 'low' : p!.refHigh != null && p!.value > p!.refHigh ? 'high' : 'ok'
                  return (
                    <Link key={d.code} to={`/verlauf?c=${d.code}`} className="rounded-lg border border-slate-200 p-3 hover:border-brand-500" title={d.description}>
                      <div className="text-xs text-slate-500">{d.name}</div>
                      <div className="flex items-baseline gap-2">
                        <span className="text-xl font-semibold">{fmt(p!.value, d.decimals)}</span>
                        <span className="text-xs text-slate-400">{d.unit}</span>
                        <StatusPill s={st} />
                      </div>
                      <div className="text-xs text-slate-400">
                        Referenz: {d.refLow != null ? `≥ ${fmt(d.refLow, 2)}` : ''}{d.refLow != null && d.refHigh != null ? ' und ' : ''}{d.refHigh != null ? `≤ ${fmt(d.refHigh, 2)}` : ''}
                      </div>
                    </Link>
                  )
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function InfoTip({ text }: { text: string }) {
  const [open, setOpen] = useState(false)
  return (
    <span className="relative ml-1 inline-block align-middle">
      <button type="button" aria-label="Erklärung" onClick={() => setOpen(!open)} onBlur={() => setOpen(false)}
        className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-slate-300 text-[10px] leading-none text-slate-400 hover:border-brand-500 hover:text-brand-600">i</button>
      {open && (
        <span className="absolute left-0 top-5 z-20 w-72 rounded-lg border border-slate-200 bg-white p-2 text-xs font-normal text-slate-600 shadow-lg">{text}</span>
      )}
    </span>
  )
}

function formatRange(lo: number | null, hi: number | null): string {
  if (lo != null && hi != null) return `${fmt(lo, 3)} – ${fmt(hi, 3)}`
  if (hi != null) return `< ${fmt(hi, 3)}`
  if (lo != null) return `> ${fmt(lo, 3)}`
  return ''
}
