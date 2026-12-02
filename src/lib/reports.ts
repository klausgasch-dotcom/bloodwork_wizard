import { supabase } from './supabase'
import { normalizeName, saveAlias } from './catalog'
import type { PreviousValue } from './extract'
import type { Analyte, Comparator, LabValue } from './types'
import { parseNumber, toCanonical } from './units'

export { parseNumber }

export interface EditableRow extends LabValue {
  key: string
  /** true when the user changed the mapping manually -> learn alias */
  manualMapping?: boolean
  /** previous measurements printed next to the result ("Vorwert vom") */
  previous?: PreviousValue[]
}

export const PREVIOUS_METHOD = 'vorwert'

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

  // a real report supersedes values that were only known from "Vorwert" columns of other reports
  if (meta.extraction_method !== PREVIOUS_METHOD) {
    await removeSupersededPrevious(meta.report_date, values.map((v) => v.analyte_code).filter((c): c is string => !!c), reportId!)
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

const rowKey = (code: string | null, rawName: string) => code ?? `raw:${normalizeName(rawName)}`

async function removeSupersededPrevious(date: string, codes: string[], keepReportId: string) {
  if (!codes.length) return
  const { data: prevReports } = await supabase
    .from('lab_reports').select('id').eq('report_date', date).eq('extraction_method', PREVIOUS_METHOD).neq('id', keepReportId)
  for (const r of prevReports ?? []) {
    await supabase.from('lab_values').delete().eq('report_id', r.id).in('analyte_code', codes)
    const { count } = await supabase.from('lab_values').select('id', { count: 'exact', head: true }).eq('report_id', r.id)
    if (!count) await supabase.from('lab_reports').delete().eq('id', r.id)
  }
}

/** Number of distinct dates/values that importPrevious would consider (for the review screen). */
export function previousSummary(rows: EditableRow[], currentDate: string) {
  const dates = new Set<string>()
  let n = 0
  for (const r of rows) for (const p of r.previous ?? []) {
    if (!p.date || p.date === currentDate || (p.value == null && !p.value_text)) continue
    dates.add(p.date)
    n++
  }
  return { dates: [...dates].sort(), count: n }
}

/**
 * Store previous values ("Vorwert vom") as historical measurements.
 * Per date: values already present in any report of that date are skipped; the rest go into
 * one report per date marked as PREVIOUS_METHOD (created if needed). Reference ranges are taken
 * from the current report, because the old range is not printed.
 */
export async function importPrevious(rows: EditableRow[], currentDate: string, sourceLabel: string, byCode: Map<string, Analyte>) {
  const byDate = new Map<string, { row: EditableRow; p: PreviousValue }[]>()
  for (const row of rows) {
    if (!row.raw_name.trim()) continue
    for (const p of row.previous ?? []) {
      if (!p.date || !/^\d{4}-\d{2}-\d{2}$/.test(p.date) || p.date === currentDate) continue
      if (p.value == null && !p.value_text) continue
      byDate.set(p.date, [...(byDate.get(p.date) ?? []), { row, p }])
    }
  }
  if (!byDate.size) return 0

  const { data: existing, error } = await supabase
    .from('lab_reports')
    .select('id, report_date, extraction_method, lab_values(analyte_code, raw_name)')
    .in('report_date', [...byDate.keys()])
  if (error) throw error

  let inserted = 0
  for (const [date, items] of byDate) {
    const sameDay = (existing ?? []).filter((r) => r.report_date === date)
    const present = new Set<string>()
    for (const r of sameDay) for (const v of (r.lab_values ?? []) as { analyte_code: string | null; raw_name: string }[]) present.add(rowKey(v.analyte_code, v.raw_name))
    const todo = items.filter(({ row }) => {
      const k = rowKey(row.analyte_code, row.raw_name)
      if (present.has(k)) return false
      present.add(k)
      return true
    })
    if (!todo.length) continue

    let targetId = sameDay.find((r) => r.extraction_method === PREVIOUS_METHOD)?.id as string | undefined
    if (!targetId) {
      const { data, error: insErr } = await supabase.from('lab_reports').insert({
        report_date: date,
        title: 'Vorwerte',
        notes: `Aus der Vorwert-Spalte von ${sourceLabel} übernommen; Referenzbereich vom aktuellen Befund.`,
        extraction_method: PREVIOUS_METHOD,
      }).select('id').single()
      if (insErr) throw insErr
      targetId = data.id as string
    }
    const values = todo.map(({ row, p }, i) => {
      const a = row.analyte_code ? byCode.get(row.analyte_code) : undefined
      const unit = row.unit?.trim() || null
      return {
        report_id: targetId, analyte_code: row.analyte_code, raw_name: row.raw_name.trim(),
        value: p.value, value_text: p.value_text, comparator: p.comparator, unit,
        value_canonical: a ? toCanonical(a, p.value, unit) : null,
        ref_low: row.ref_low, ref_high: row.ref_high, ref_text: row.ref_text, flag: null, sort_order: 1000 + i,
      }
    })
    const { error: vErr } = await supabase.from('lab_values').insert(values)
    if (vErr) throw vErr
    inserted += values.length
  }
  return inserted
}
