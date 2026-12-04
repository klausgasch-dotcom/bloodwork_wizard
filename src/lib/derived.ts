import type { Profile } from './types'
import { ageAt } from './catalog'

/** Values of one report in canonical units, keyed by analyte code. */
export type ReportValues = Record<string, number>

export interface DerivedMetric {
  code: string
  name: string
  unit: string
  category: string
  decimals: number
  refLow: number | null
  refHigh: number | null
  description: string
  compute: (v: ReportValues, ctx: { profile: Profile | null; date: string }) => number | null
}

const has = (v: ReportValues, ...codes: string[]) => codes.every((c) => v[c] != null && Number.isFinite(v[c]))

const neut = (v: ReportValues) => v.NEUT_A ?? (has(v, 'NEUT_P', 'LEUK') ? (v.NEUT_P * v.LEUK) / 100 : undefined)
const lymph = (v: ReportValues) => v.LYMPH_A ?? (has(v, 'LYMPH_P', 'LEUK') ? (v.LYMPH_P * v.LEUK) / 100 : undefined)

/** CKD-EPI 2021 (race-free), creatinine in mg/dl. */
export function ckdEpi2021(scr: number, age: number, sex: 'm' | 'f'): number {
  const k = sex === 'f' ? 0.7 : 0.9
  const a = sex === 'f' ? -0.241 : -0.302
  const r = scr / k
  return 142 * Math.min(r, 1) ** a * Math.max(r, 1) ** -1.2 * 0.9938 ** age * (sex === 'f' ? 1.012 : 1)
}

export const DERIVED: DerivedMetric[] = [
  {
    code: 'D_NLR', name: 'Neutrophilen/Lymphozyten-Ratio (NLR)', unit: '', category: 'Abgeleitet: Entzündung', decimals: 2,
    refLow: 0.78, refHigh: 3.53,
    description: 'Neutrophile ÷ Lymphozyten. Unspezifischer Marker für systemische Entzündung / Stress.',
    compute: (v) => {
      const n = neut(v), l = lymph(v)
      if (n != null && l) return n / l
      return has(v, 'NEUT_P', 'LYMPH_P') && v.LYMPH_P ? v.NEUT_P / v.LYMPH_P : null
    },
  },
  {
    code: 'D_PLR', name: 'Thrombozyten/Lymphozyten-Ratio (PLR)', unit: '', category: 'Abgeleitet: Entzündung', decimals: 0,
    refLow: 50, refHigh: 180,
    description: 'Thrombozyten ÷ Lymphozyten (absolut).',
    compute: (v) => { const l = lymph(v); return v.THRO != null && l ? v.THRO / l : null },
  },
  {
    code: 'D_SII', name: 'Systemischer Immun-Entzündungs-Index (SII)', unit: '', category: 'Abgeleitet: Entzündung', decimals: 0,
    refLow: null, refHigh: 600,
    description: 'Thrombozyten × Neutrophile ÷ Lymphozyten (je 10³/µl).',
    compute: (v) => { const n = neut(v), l = lymph(v); return v.THRO != null && n != null && l ? (v.THRO * n) / l : null },
  },
  {
    code: 'D_MENTZER', name: 'Mentzer-Index', unit: '', category: 'Abgeleitet: Blutbild', decimals: 1,
    refLow: 13, refHigh: null,
    description: 'MCV ÷ Erythrozyten. < 13 spricht eher für Thalassämie-Trait, > 13 eher für Eisenmangel (nur bei Mikrozytose aussagekräftig).',
    compute: (v) => (has(v, 'MCV', 'ERY') && v.ERY ? v.MCV / v.ERY : null),
  },
  {
    code: 'D_DERITIS', name: 'De-Ritis-Quotient (GOT/GPT)', unit: '', category: 'Abgeleitet: Leber', decimals: 2,
    refLow: null, refHigh: 1,
    description: 'GOT ÷ GPT. Werte > 1 bei erhöhten Transaminasen deuten eher auf tiefere Leberzellschäden.',
    compute: (v) => (has(v, 'ASAT', 'ALAT') && v.ALAT ? v.ASAT / v.ALAT : null),
  },
  {
    code: 'D_LDLHDL', name: 'LDL/HDL-Quotient', unit: '', category: 'Abgeleitet: Lipide', decimals: 2,
    refLow: null, refHigh: 3,
    description: 'LDL ÷ HDL. Zielwert abhängig vom Risikoprofil (< 3, bei hohem Risiko < 2).',
    compute: (v) => (has(v, 'LDL', 'HDL') && v.HDL ? v.LDL / v.HDL : null),
  },
  {
    code: 'D_CHOLHDL', name: 'Gesamtcholesterin/HDL', unit: '', category: 'Abgeleitet: Lipide', decimals: 2,
    refLow: null, refHigh: 5,
    description: 'Cholesterin ÷ HDL.',
    compute: (v) => (has(v, 'CHOL', 'HDL') && v.HDL ? v.CHOL / v.HDL : null),
  },
  {
    code: 'D_NONHDL', name: 'Non-HDL-Cholesterin', unit: 'mg/dl', category: 'Abgeleitet: Lipide', decimals: 0,
    refLow: null, refHigh: 130,
    description: 'Gesamtcholesterin − HDL.',
    compute: (v) => (has(v, 'CHOL', 'HDL') ? v.CHOL - v.HDL : null),
  },
  {
    code: 'D_TGHDL', name: 'Triglyceride/HDL', unit: '', category: 'Abgeleitet: Lipide', decimals: 2,
    refLow: null, refHigh: 2,
    description: 'TG ÷ HDL (mg/dl). Surrogatmarker für Insulinresistenz.',
    compute: (v) => (has(v, 'TG', 'HDL') && v.HDL ? v.TG / v.HDL : null),
  },
  {
    code: 'D_HOMA', name: 'HOMA-IR', unit: '', category: 'Abgeleitet: Zucker', decimals: 2,
    refLow: null, refHigh: 2.5,
    description: 'Nüchtern-Glucose (mg/dl) × Nüchtern-Insulin (µU/ml) ÷ 405.',
    compute: (v) => (has(v, 'GLUC', 'INSULIN') ? (v.GLUC * v.INSULIN) / 405 : null),
  },
  {
    code: 'D_TSAT', name: 'Transferrinsättigung (berechnet)', unit: '%', category: 'Abgeleitet: Eisen', decimals: 0,
    refLow: 16, refHigh: 45,
    description: 'Eisen (µmol/l) ÷ (Transferrin (g/l) × 25,1) × 100.',
    compute: (v) => (has(v, 'FE', 'TRF') && v.TRF ? (v.FE / 5.585 / ((v.TRF / 100) * 25.1)) * 100 : null),
  },
  {
    code: 'D_CA_KORR', name: 'Calcium (albuminkorrigiert)', unit: 'mmol/l', category: 'Abgeleitet: Elektrolyte', decimals: 2,
    refLow: 2.15, refHigh: 2.55,
    description: 'Ca + 0,02 × (40 − Albumin in g/l).',
    compute: (v) => (has(v, 'CA', 'ALB') ? v.CA + 0.02 * (40 - v.ALB * 10) : null),
  },
  {
    code: 'D_EGFR', name: 'eGFR CKD-EPI 2021 (berechnet)', unit: 'ml/min/1.73m²', category: 'Abgeleitet: Niere', decimals: 0,
    refLow: 60, refHigh: null,
    description: 'Aus Kreatinin, Alter und Geschlecht (Profil) berechnet. Ab 90 normal, 60–89 leicht vermindert (allein meist ohne Bedeutung, mit dem Alter üblich), unter 60 eingeschränkt.',
    compute: (v, { profile, date }) => {
      if (v.KREA == null || !profile?.sex) return null
      const age = ageAt(profile.birth_date, date)
      return age == null ? null : ckdEpi2021(v.KREA, age, profile.sex)
    },
  },
]
