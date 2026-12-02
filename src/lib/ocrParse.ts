import type { Comparator } from './types'
import { parseNumber } from './units'

export interface ParsedLine {
  name: string
  value: number | null
  comparator: Comparator | null
  unit: string | null
  ref_low: number | null
  ref_high: number | null
  ref_text: string | null
  flag: string | null
}

// Method suffixes printed after parameter names (PäLG/SYNLAB) and lab test codes like "3587.H1"
const METHOD_SUFFIX = /\s+(FCM|IMP|PHO|RECH|ENZ|ISE|JAF|HPLC|ELPH|CMIA|CLIA|ECLIA|NEPH|TURB)\b.*$/
const LEADING_CODE = /^\d{3,5}(\.[A-Z]\d)?\s+/

// Frequent Tesseract misreads in lab units
const UNIT_FIXES: [RegExp, string][] = [
  [/^[Il|1]nl$/, '/nl'], [/^[Il|1]pl$/, '/pl'], [/^[Il|1]ul$/, '/µl'],
  [/^Uu\/l$/i, 'U/l'], [/^U\/[I1|]$/, 'U/l'],
  [/^mg\/d[I1!|]$/, 'mg/dl'], [/^g\/d[I1!|]$/, 'g/dl'], [/^mg\/[I1!|]$/, 'mg/l'],
  [/^mmol\/[I1!|]$/, 'mmol/l'], [/^ug\/d[lI1!|]$/, 'µg/dl'], [/^ng\/m[lI1!|]$/, 'ng/ml'], [/^pg\/m[lI1!|]$/, 'pg/ml'],
  [/^f[I1|]$/, 'fl'],
  [/^(m?g)\/d[1Il!|ı]+l?[ı|]*$/i, '$1/dl'], [/^[yµu]g\/d[lI1!|ı]+$/i, 'µg/dl'], [/^[yµu]l$/i, '/µl'], [/^\/[yµu]l$/i, '/µl'],
]

/** Remove OCR-garbled method suffixes ("Leukozyten "CM", "Eisen nn", "Calcium PPO ' “+") and trailing punctuation. */
function cleanName(raw: string): string {
  const base = raw.trim().replace(METHOD_SUFFIX, '')
  const tokens = base.split(' ')
  while (tokens.length > 1) {
    const t = tokens[tokens.length - 1]
    const junk = !/[a-zäöüß]{3,}/.test(t) || t.length <= 2 || /["'“”°}{;]/.test(t)
    if (!junk || /^(abs\.?|absolut)$/i.test(t)) break
    tokens.pop()
  }
  return tokens.join(' ').replace(/[,.:↑↓†!;]+$/, '').trim()
}

/** Units that look like real units after fixing (used to drop OCR noise lines). */
export function plausibleUnit(u: string | null): boolean {
  return !!u && /^(%|‰|fl|pg|s|sek|index|kA|\/(nl|pl|µl)|[a-zµ]{1,4}\/[a-zµ0-9.²]{1,12}|mm\/h)$/i.test(u)
}

function fixUnit(u: string | undefined): string | null {
  if (!u) return null
  for (const [re, rep] of UNIT_FIXES) if (re.test(u)) return u.replace(re, rep)
  return u
}

const NUM = String.raw`\d+(?:[.,]\d+)?`
const LINE = new RegExp(
  String.raw`^(?<name>[A-Za-zÄÖÜäöüßγ][^\d<>]*?)\s+(?<cmp><=|>=|<|>)?\s*(?<val>${NUM})\s*(?<flag>[+\-*↑↓]{1,2}|[HL](?=\s))?\s*(?<unit>[^\s\d][^\s]*)?\s*(?<ref>.*)$`,
)

/** Heuristic parser for OCR text of tabular lab reports; used when the AI step is off or fails. */
export function parseOcrText(text: string): ParsedLine[] {
  const out: ParsedLine[] = []
  for (const raw of text.split('\n')) {
    const line = raw.replace(/[|¦]/g, ' ').replace(/\s+/g, ' ').trim().replace(LEADING_CODE, '').replace(/\s+(FCM|IMP|PHO|RECH|ENZ|ISE|JAF|HPLC|ELPH|CMIA|CLIA|ECLIA)(?=\s)/, '')
    if (line.length < 4) continue
    const m = line.match(LINE)
    if (!m?.groups) continue
    let name = cleanName(m.groups.name)
    if (/^absolut$/i.test(name) && out.length) name = `${out[out.length - 1].name.replace(/ absolut$/, '')} absolut`
    if (name.length < 2 || /^(patient|geb|datum|abnahme|seite|tel|fax)/i.test(name)) continue
    const ref = (m.groups.ref ?? '').trim()
    let ref_low: number | null = null, ref_high: number | null = null
    const range = ref.match(new RegExp(String.raw`(${NUM})\s*[-–]\s*(${NUM})`))
    if (range) { ref_low = parseNumber(range[1]); ref_high = parseNumber(range[2]) }
    else {
      const lt = ref.match(new RegExp(String.raw`^<=?\s*(${NUM})`)); if (lt) ref_high = parseNumber(lt[1])
      const gt = ref.match(new RegExp(String.raw`^>=?\s*(${NUM})`)); if (gt) ref_low = parseNumber(gt[1])
    }
    const f = m.groups.flag
    out.push({
      name,
      value: parseNumber(m.groups.val),
      comparator: (m.groups.cmp as Comparator) ?? null,
      unit: fixUnit(m.groups.unit),
      ref_low, ref_high,
      ref_text: ref || null,
      flag: f ? (/[+↑H]/.test(f) ? 'H' : /[-↓L]/.test(f) ? 'L' : 'A') : null,
    })
  }
  return out
}
