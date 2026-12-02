import { supabase } from './supabase'
import type { Analyte, Profile } from './types'
import { isUnitCompatible, normalizeUnit } from './units'

export interface Alias {
  alias: string
  unit: string
  analyte_code: string
}

export async function loadCatalog(): Promise<Analyte[]> {
  const { data, error } = await supabase.from('analytes').select('*').order('sort_order')
  if (error) throw error
  return (data ?? []).map((a) => ({
    ...a,
    ref_low_m: num(a.ref_low_m),
    ref_high_m: num(a.ref_high_m),
    ref_low_f: num(a.ref_low_f),
    ref_high_f: num(a.ref_high_f),
  })) as Analyte[]
}

export async function loadAliases(): Promise<Alias[]> {
  const { data, error } = await supabase.from('user_analyte_aliases').select('alias,unit,analyte_code')
  if (error) throw error
  return data ?? []
}

export async function saveAlias(rawName: string, unit: string | null, code: string) {
  await supabase
    .from('user_analyte_aliases')
    .upsert({ alias: normalizeName(rawName), unit: normalizeUnit(unit), analyte_code: code })
}

function num(v: unknown): number | null {
  return v == null ? null : Number(v)
}

export function normalizeName(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9%]+/g, ' ')
    .trim()
}

/**
 * Resolve a raw report line to a catalog code.
 * Order: user alias (name+unit, then name) -> AI suggestion (if unit compatible) -> synonym match (unit compatible).
 */
export function matchAnalyte(
  rawName: string,
  unit: string | null,
  suggested: string | null,
  catalog: Analyte[],
  aliases: Alias[],
): string | null {
  const byCode = new Map(catalog.map((a) => [a.code, a]))
  const name = normalizeName(rawName)
  const nu = normalizeUnit(unit)

  const alias =
    aliases.find((a) => a.alias === name && a.unit === nu) ?? aliases.find((a) => a.alias === name && a.unit === '')
  if (alias && byCode.has(alias.analyte_code)) return alias.analyte_code

  if (suggested) {
    const a = byCode.get(suggested)
    if (a && isUnitCompatible(a, unit)) return a.code
  }

  // try the name as printed, then without parenthetical additions like "(Abbott)" or "(homogen)"
  const variants = [...new Set([name, normalizeName(rawName.replace(/\([^)]*\)/g, ' '))])].filter(Boolean)
  for (const n of variants) {
    const candidates = catalog.filter(
      (a) => normalizeName(a.name) === n || a.code.toLowerCase() === n || a.synonyms.some((s) => normalizeName(s) === n),
    )
    const compatible = candidates.filter((a) => isUnitCompatible(a, unit))
    if (compatible.length > 0) return compatible[0].code
  }
  // tolerate small OCR misspellings ("Härnatokrit") on longer names
  if (name.length >= 6) {
    const maxDist = name.length > 9 ? 2 : 1
    let best: { code: string; d: number } | null = null
    for (const a of catalog) {
      if (!isUnitCompatible(a, unit)) continue
      for (const syn of [a.name, ...a.synonyms]) {
        const d = levenshtein(name, normalizeName(syn), maxDist)
        if (d <= maxDist && (!best || d < best.d)) best = { code: a.code, d }
      }
    }
    if (best) return best.code
  }
  return null
}

export function defaultRange(a: Analyte, profile: Profile | null): [number | null, number | null] {
  if (profile?.sex === 'f') return [a.ref_low_f ?? a.ref_low_m, a.ref_high_f ?? a.ref_high_m]
  return [a.ref_low_m ?? a.ref_low_f, a.ref_high_m ?? a.ref_high_f]
}

export function ageAt(birthDate: string | null, date: string): number | null {
  if (!birthDate) return null
  const b = new Date(birthDate)
  const d = new Date(date)
  let age = d.getFullYear() - b.getFullYear()
  const m = d.getMonth() - b.getMonth()
  if (m < 0 || (m === 0 && d.getDate() < b.getDate())) age--
  return age
}

/** Levenshtein distance with early exit once every cell exceeds `max`. */
export function levenshtein(a: string, b: string, max = Infinity): number {
  if (Math.abs(a.length - b.length) > max) return max + 1
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    let rowMin = i
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      rowMin = Math.min(rowMin, cur[j])
    }
    if (rowMin > max) return max + 1
    prev = cur
  }
  return prev[b.length]
}
