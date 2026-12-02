import type { Analyte, UnitFactor } from './types'

/** Normalize unit spellings so that e.g. "x10^9/L", "10E9/l" and "G/l" compare equal where intended. */
export function normalizeUnit(u: string | null | undefined): string {
  if (!u || /^\s*[-–—]?\s*$/.test(u)) return ''
  return u
    .toLowerCase()
    .trim()
    .replace(/[µμ]/g, 'u')
    .replace(/\s+/g, '')
    .replace(/³/g, '3')
    .replace(/²/g, '2')
    .replace(/\^/g, '')
    .replace(/\*/g, '')
    .replace(/^x(?=10)/, '')
    .replace(/10e(\d)/g, '10$1')
    .replace(/tsd\.?/g, '103')
    .replace(/tausend/g, '103')
    .replace(/1000\//g, '103/')
    .replace(/mio\.?/g, '106')
    .replace(/giga\//g, 'g/')
    .replace(/iu/g, 'u')
    .replace(/mval/g, 'mmol')
}

function apply(v: number, f: UnitFactor): number {
  return Array.isArray(f) ? v * f[0] + f[1] : v * f
}

/** Returns the factor for converting `unit` into the analyte's canonical unit, or undefined if not convertible. */
export function factorFor(analyte: Analyte, unit: string | null | undefined): UnitFactor | undefined {
  const n = normalizeUnit(unit)
  if (n === normalizeUnit(analyte.unit)) return 1
  for (const [k, f] of Object.entries(analyte.unit_factors)) {
    if (normalizeUnit(k) === n) return f
  }
  return undefined
}

export function isUnitCompatible(analyte: Analyte, unit: string | null | undefined): boolean {
  if (!unit) return true
  return factorFor(analyte, unit) !== undefined
}

export function toCanonical(analyte: Analyte, value: number | null, unit: string | null): number | null {
  if (value == null) return null
  const f = factorFor(analyte, unit ?? analyte.unit)
  if (f === undefined) return unit ? null : value
  return round(apply(value, f), 6)
}

export function round(v: number, digits: number): number {
  const p = 10 ** digits
  return Math.round(v * p) / p
}

export function fmt(v: number | null | undefined, decimals = 2): string {
  if (v == null || Number.isNaN(v)) return '–'
  return v.toLocaleString('de-DE', { maximumFractionDigits: decimals, minimumFractionDigits: 0 })
}

export function parseNumber(s: string): number | null {
  const t = s.trim().replace(/\s/g, '')
  if (!t) return null
  // "1.234,5" -> 1234.5 ; "1,5" -> 1.5 ; "1.5" -> 1.5
  const norm = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t
  const n = Number(norm)
  return Number.isFinite(n) ? n : null
}
