import { supabase } from './supabase'
import { saveAlias } from './catalog'
import type { Analyte, Comparator, LabValue } from './types'
import { parseNumber, toCanonical } from './units'

export { parseNumber }

export interface EditableRow extends LabValue {
  key: string
  /** true when the user changed the mapping manually -> learn alias */
  manualMapping?: boolean
}

export interface ReportMeta {
  report_date: string
  lab_name: string
  title: string
  notes: string
  extraction_method: string | null
}

let counter = 0
export const newKey = () => `r${Date.now().toString(36)}${(counter++).toString(36)}`

export function emptyRow(sort: number): EditableRow {
  return {
    key: newKey(), analyte_code: null, raw_name: '', value: null, value_text: null, comparator: null,
    unit: null, value_canonical: null, ref_low: null, ref_high: null, ref_text: null, flag: null, sort_order: sort,
  }
}

/** Parse an input like "<0,5", "12,3" or "negativ" into value/comparator/text. */
export function parseResult(s: string): { value: number | null; comparator: Comparator | null; value_text: string | null } {
  const m = s.trim().match(/^(<=|>=|<|>)?\s*([-+]?[\d.,]+)$/)
  if (m) {
    const v = parseNumber(m[2])
    if (v != null) return { value: v, comparator: (m[1] as Comparator) ?? null, value_text: null }
  }
  return { value: null, comparator: null, value_text: s.trim() || null }
}

export function formatResult(r: Pick<LabValue, 'value' | 'comparator' | 'value_text'>): string {
  if (r.value != null) return `${r.comparator ?? ''}${String(r.value).replace('.', ',')}`
  return r.value_text ?? ''
}

export async function saveReport(meta: ReportMeta, rows: EditableRow[], byCode: Map<string, Analyte>, existingId?: string) {
  let reportId = existingId
  const reportRow = {
    report_date: meta.report_date,
    lab_name: meta.lab_name || null,
    title: meta.title || null,
    notes: meta.notes || null,
    extraction_method: meta.extraction_method,
  }
  if (reportId) {
    const { error } = await supabase.from('lab_reports').update(reportRow).eq('id', reportId)
    if (error) throw error
    const { error: delErr } = await supabase.from('lab_values').delete().eq('report_id', reportId)
    if (delErr) throw delErr
  } else {
    const { data, error } = await supabase.from('lab_reports').insert(reportRow).select('id').single()
    if (error) throw error
    reportId = data.id as string
  }

  const values = rows
    .filter((r) => r.raw_name.trim() && (r.value != null || r.value_text))
    .map((r, i) => {
      const a = r.analyte_code ? byCode.get(r.analyte_code) : undefined
      return {
        report_id: reportId,
        analyte_code: r.analyte_code,
        raw_name: r.raw_name.trim(),
        value: r.value,
        value_text: r.value_text,
        comparator: r.comparator,
        unit: r.unit?.trim() || null,
        value_canonical: a ? toCanonical(a, r.value, r.unit?.trim() || null) : null,
        ref_low: r.ref_low,
        ref_high: r.ref_high,
        ref_text: r.ref_text,
        flag: r.flag,
        sort_order: i,
      }
    })
  if (values.length) {
    const { error } = await supabase.from('lab_values').insert(values)
    if (error) throw error
  }

  await Promise.all(
    rows.filter((r) => r.manualMapping && r.analyte_code && r.raw_name.trim()).map((r) => saveAlias(r.raw_name, r.unit, r.analyte_code!)),
  )
  return reportId!
}

export async function deleteReport(id: string) {
  const { error } = await supabase.from('lab_reports').delete().eq('id', id)
  if (error) throw error
}
