export type UnitFactor = number | [number, number]

export interface Analyte {
  code: string
  name: string
  category: string
  unit: string
  unit_factors: Record<string, UnitFactor>
  synonyms: string[]
  ref_low_m: number | null
  ref_high_m: number | null
  ref_low_f: number | null
  ref_high_f: number | null
  decimals: number
  sort_order: number
}

export interface Profile {
  id: string
  display_name: string | null
  sex: 'm' | 'f' | null
  birth_date: string | null
}

export interface LabReport {
  id: string
  report_date: string
  lab_name: string | null
  title: string | null
  notes: string | null
  extraction_method: string | null
  created_at: string
}

export type Comparator = '<' | '>' | '<=' | '>='

export interface LabValue {
  id?: string
  report_id?: string
  analyte_code: string | null
  raw_name: string
  value: number | null
  value_text: string | null
  comparator: Comparator | null
  unit: string | null
  value_canonical: number | null
  ref_low: number | null
  ref_high: number | null
  ref_text: string | null
  flag: string | null
  sort_order: number
}

/** One point in a time series (canonical units). */
export interface SeriesPoint {
  date: string
  reportId: string
  value: number
  refLow: number | null
  refHigh: number | null
  comparator: Comparator | null
  flag: string | null
}

/** A selectable series: catalog analyte or derived metric. */
export interface SeriesDef {
  code: string
  name: string
  unit: string
  category: string
  decimals: number
  derived: boolean
  description?: string
}
