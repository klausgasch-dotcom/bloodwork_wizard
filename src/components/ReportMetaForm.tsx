import type { ReportMeta } from '../lib/reports'

export default function ReportMetaForm({ meta, setMeta }: { meta: ReportMeta; setMeta: (m: ReportMeta) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div>
        <label className="label">Datum der Abnahme *</label>
        <input type="date" className="input" required value={meta.report_date} onChange={(e) => setMeta({ ...meta, report_date: e.target.value })} />
      </div>
      <div>
        <label className="label">Labor / Praxis</label>
        <input className="input" value={meta.lab_name} onChange={(e) => setMeta({ ...meta, lab_name: e.target.value })} />
      </div>
      <div>
        <label className="label">Titel</label>
        <input className="input" value={meta.title} placeholder="z. B. Großes Blutbild" onChange={(e) => setMeta({ ...meta, title: e.target.value })} />
      </div>
      <div>
        <label className="label">Notiz</label>
        <input className="input" value={meta.notes} placeholder="z. B. nüchtern, nach Infekt" onChange={(e) => setMeta({ ...meta, notes: e.target.value })} />
      </div>
    </div>
  )
}
