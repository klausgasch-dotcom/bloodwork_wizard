import type { Analyte, LabReport, LabValue } from './types'

const esc = (v: unknown) => {
  const s = v == null ? '' : String(v)
  return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
const num = (v: number | null | undefined) => (v == null ? '' : String(v).replace('.', ','))

/** Long-format CSV (one row per value), semicolon-separated with decimal commas for German Excel. */
export function valuesToCsv(reports: LabReport[], values: (LabValue & { report_id: string })[], byCode: Map<string, Analyte>): string {
  const byId = new Map(reports.map((r) => [r.id, r]))
  const header = ['Datum', 'Bericht', 'Labor', 'Herkunft', 'Parameter (Bericht)', 'Parameter', 'Code', 'Vergleich', 'Wert', 'Text', 'Einheit',
    'Wert (einheitlich)', 'Einheit (einheitlich)', 'Ref. min', 'Ref. max', 'Referenz (Text)', 'Flag']
  const rows = values
    .filter((v) => byId.has(v.report_id))
    .sort((a, b) => byId.get(a.report_id)!.report_date.localeCompare(byId.get(b.report_id)!.report_date) || a.sort_order - b.sort_order)
    .map((v) => {
      const r = byId.get(v.report_id)!
      const a = v.analyte_code ? byCode.get(v.analyte_code) : undefined
      return [r.report_date, r.title ?? '', r.lab_name ?? '', r.extraction_method === 'vorwert' ? 'Vorwert' : 'Bericht',
        v.raw_name, a?.name ?? '', v.analyte_code ?? '', v.comparator ?? '', num(v.value), v.value_text ?? '', v.unit ?? '',
        num(v.value_canonical), a?.unit ?? '', num(v.ref_low), num(v.ref_high), v.ref_text ?? '', v.flag ?? '']
    })
  return '﻿' + [header, ...rows].map((r) => r.map(esc).join(';')).join('\r\n')
}

export function download(filename: string, content: string, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
