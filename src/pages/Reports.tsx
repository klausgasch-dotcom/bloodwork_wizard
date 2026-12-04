import { Link } from 'react-router-dom'
import { useLabData } from '../lib/data'
import { valueStatus } from '../lib/status'

export function formatDate(d: string) {
  return new Date(d + 'T00:00:00').toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

export default function Reports() {
  const { reports, values, allReports, setYears } = useLabData()
  const sorted = [...reports].sort((a, b) => b.report_date.localeCompare(a.report_date))

  if (!reports.length && allReports.length) {
    return (
      <div className="card mx-auto max-w-xl py-10 text-center">
        <p className="text-slate-600">Keine Berichte in den gewählten Jahren.</p>
        <button className="btn-secondary mt-4" onClick={() => setYears([])}>Alle Jahre anzeigen</button>
      </div>
    )
  }

  if (!reports.length) {
    return (
      <div className="card mx-auto max-w-xl py-10 text-center">
        <h1 className="text-xl font-semibold">Noch keine Berichte</h1>
        <p className="mt-2 text-slate-500">Lesen Sie Ihren ersten Laborbericht ein. PDF oder Foto genügt.</p>
        <Link to="/neu" className="btn-primary mt-5">Bericht einlesen</Link>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between">
        <h1 className="text-2xl font-semibold">Berichte</h1>
        <span className="text-sm text-slate-500">{reports.length} Berichte · {values.length} Werte</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {sorted.map((r) => {
          const vs = values.filter((v) => v.report_id === r.id)
          const high = vs.filter((v) => valueStatus(v) === 'high').length
          const low = vs.filter((v) => valueStatus(v) === 'low').length
          return (
            <Link key={r.id} to={`/bericht/${r.id}`} className="card transition hover:border-brand-500 hover:shadow">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-lg font-semibold">{formatDate(r.report_date)}</div>
                  <div className="text-sm text-slate-600">{r.title || 'Laborbericht'}</div>
                  {r.lab_name && <div className="text-xs text-slate-400">{r.lab_name}</div>}
                  {r.extraction_method === 'vorwert' && <div className="text-xs text-slate-400">aus Vorwert-Spalten übernommen</div>}
                </div>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{vs.length} Werte</span>
              </div>
              <div className="mt-3 flex gap-2 text-xs">
                {high > 0 && <span className="pill-high">{high} erhöht</span>}
                {low > 0 && <span className="pill-low">{low} erniedrigt</span>}
                {high + low === 0 && <span className="pill-ok">alle im Referenzbereich</span>}
              </div>
            </Link>
          )
        })}
      </div>
    </div>
  )
}
