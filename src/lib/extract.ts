import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { Comparator } from './types'

export interface ExtractedValue {
  name: string
  code: string | null
  value: number | null
  comparator: Comparator | null
  value_text: string | null
  unit: string | null
  ref_low: number | null
  ref_high: number | null
  ref_text: string | null
  flag: string | null
  previous?: PreviousValue[]
}

export interface PreviousValue {
  date: string | null
  value: number | null
  comparator: Comparator | null
  value_text: string | null
}

export interface Extraction {
  report_date: string | null
  lab_name: string | null
  title: string | null
  values: ExtractedValue[]
  warnings: string[]
}

export async function extractWithAi(text: string, images: { media_type: string; data: string }[]): Promise<Extraction> {
  const { data, error } = await supabase.functions.invoke('extract-lab-report', { body: { text, images } })
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const body = await error.context.json().catch(() => null)
      throw new Error(body?.error ?? `Fehler ${error.context.status}`)
    }
    throw error
  }
  return data as Extraction
}
